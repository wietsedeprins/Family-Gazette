import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { PrivacyEnv } from '@fgos/config';
import type { PrismaClient } from '@fgos/database';
import {
  dataExportKey,
  defaultNotificationPreferences,
  originalKey,
  originalType,
  variantKey,
} from '@fgos/domain';
import { type EmailProvider, letter, type ObjectStorage } from '@fgos/integrations';
import { type KeepsakeSheet, keepsakeSheetHtml, keepsakeSheetSpec } from '@fgos/publication';
import { ZipFile } from 'yazl';
import { draw } from './browser.js';
import { exportPageHtml } from './export-page.js';
import { finishPdf } from './pdf.js';

export interface PrivacyServices {
  database: PrismaClient;
  storage: ObjectStorage;
  email: EmailProvider;
  appUrl: string;
  periods: PrivacyEnv;
  browserPath?: string | undefined;
}

export const DAY = 24 * 60 * 60 * 1_000;
export const dataPage = (appUrl: string) => `${appUrl.replace(/\/$/, '')}/gegevens`;

const day = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Puts what somebody wrote, sent and may read in one ZIP. Safe to repeat: every attempt writes a
 * file of its own, and only a finished one is recorded.
 */
export async function exportData(services: PrivacyServices, requestId: string): Promise<void> {
  const { database, storage, email, appUrl, periods } = services;
  const request = await database.dataRequest.findUnique({
    where: { id: requestId },
    include: { users: { select: { email: true, status: true } } },
  });
  if (request?.kind !== 'export' || request.status !== 'queued') return;
  const folder = await mkdtemp(join(tmpdir(), 'fgos-export-'));
  try {
    const path = join(folder, 'data.zip');
    await writeZip(services, request.userId, path);
    const { size } = await stat(path);
    const storageKey = dataExportKey(requestId, randomUUID());
    await storage.writeFile(storageKey, path, 'application/zip');
    const now = new Date();
    const { count } = await database.dataRequest.updateMany({
      where: { id: requestId, status: 'queued' },
      data: {
        status: 'ready',
        storageKey,
        fileSizeBytes: size,
        completedAt: now,
        expiresAt: new Date(now.getTime() + periods.DATA_EXPORT_DAYS * DAY),
      },
    });
    if (count === 0) return storage.remove([storageKey]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
  // The file is there, and the page says so too. A mail that fails is no reason to start again.
  await email
    .send(
      letter({
        to: request.users.email,
        subject: 'Je gegevens staan klaar',
        heading: 'Je gegevens staan klaar',
        intro: `Alles wat je schreef en instuurde zit in één bestand. Je kunt het ${periods.DATA_EXPORT_DAYS} dagen ophalen. Daarna ruimen we het op.`,
        action: 'Haal je gegevens op',
        link: dataPage(appUrl),
        closing: 'Je meldt je eerst aan, zodat niemand anders erbij kan.',
      }),
    )
    .catch(() => undefined);
}

export async function failExport({ database }: PrivacyServices, requestId: string): Promise<void> {
  await database.dataRequest.updateMany({
    where: { id: requestId, kind: 'export', status: 'queued' },
    data: { status: 'failed', completedAt: new Date() },
  });
}

async function writeZip(
  { database, storage, browserPath }: PrivacyServices,
  userId: string,
  path: string,
): Promise<void> {
  const [data, photos, gazettes] = await Promise.all([
    collectData(database, userId),
    database.mediaAsset.findMany({
      where: { uploadedBy: userId, processingStatus: 'ready' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, createdAt: true, mimeType: true },
    }),
    database.generatedDocument.findMany({
      where: {
        documentType: 'digital_pdf',
        editions: {
          status: { notIn: ['failed', 'cancelled'] },
          approvedAt: { not: null },
          families: { familyMembers: { some: { userId, status: 'active' } } },
        },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        storageKey: true,
        editions: {
          select: { id: true, periodStart: true, periodEnd: true, publicationType: true },
        },
      },
    }),
  ]);
  const papers = gazettes.map(({ storageKey, editions }) => ({
    key: storageKey,
    name: `kranten/${day(editions.periodStart)}-${editions.publicationType}-${editions.id}.pdf`,
    edition: editions,
  }));
  const pictures = await Promise.all(
    photos.map(async ({ id, createdAt, mimeType }) => {
      const full = (await storage.size(originalKey(id))) !== undefined;
      const extension = full && originalType(mimeType) === 'image/png' ? 'png' : 'jpg';
      return {
        key: full ? originalKey(id) : variantKey(id, 'print'),
        name: `fotos/${day(createdAt)}-${id}.${extension}`,
        id,
      };
    }),
  );
  // One that is gone should not keep the rest from its owner, and no page may point at it.
  const stored = async <T extends { key: string }>(wanted: T[]): Promise<T[]> => {
    const found: T[] = [];
    for (const file of wanted) {
      if ((await storage.size(file.key)) !== undefined) found.push(file);
    }
    return found;
  };
  const [foundPictures, foundPapers] = [await stored(pictures), await stored(papers)];
  const page = exportPageHtml({
    ...data,
    photoFiles: new Map(foundPictures.map(({ id, name }) => [id, name])),
    gazettes: foundPapers.map(({ name, edition }) => ({
      file: name,
      yearbook: edition.publicationType === 'yearbook',
      periodStart: edition.periodStart,
      periodEnd: edition.periodEnd,
    })),
  });
  const yearbooks = foundPapers.filter(({ edition }) => edition.publicationType === 'yearbook');
  const sheet = await drawKeepsake(
    {
      name: data.profile.displayName,
      madeAt: data.madeAt,
      messages: data.messages.length,
      photos: foundPictures.length,
      gazettes: foundPapers.length - yearbooks.length,
      yearbooks: yearbooks.length,
    },
    browserPath,
  );
  const zip = new ZipFile();
  const written = pipeline(zip.outputStream, createWriteStream(path));
  // `written` reports it too, but without a listener an error would end the process.
  const broken = new Promise<never>((_resolve, reject) => {
    zip.on('error', reject);
  });
  zip.addBuffer(Buffer.from(JSON.stringify(data, null, 2)), 'gegevens.json');
  zip.addBuffer(Buffer.from(page), 'lees-mij.html');
  zip.addBuffer(Buffer.from(sheet), 'bewaarblad.pdf');
  for (const { key, name } of [...foundPictures, ...foundPapers]) {
    // Opened when its turn comes, so one file at a time is in memory. They are compressed already.
    zip.addReadStreamLazy(name, { compress: false }, (done) => {
      storage.read(key).then(
        (bytes) => done(null, Readable.from([bytes])),
        (error: unknown) => done(error, Readable.from([])),
      );
    });
  }
  zip.end();
  await Promise.race([written, broken]);
}

/** The page to print and keep with the files. */
async function drawKeepsake(
  sheet: KeepsakeSheet,
  browserPath: string | undefined,
): Promise<Uint8Array> {
  const { trimWidthMm: widthMm, trimHeightMm: heightMm } = keepsakeSheetSpec;
  const { pdf } = await draw(
    {
      html: keepsakeSheetHtml(sheet),
      widthMm,
      heightMm,
      photo: () => Promise.resolve(undefined),
    },
    browserPath,
  );
  return finishPdf(pdf, {
    spec: keepsakeSheetSpec,
    bleed: false,
    pageCount: 1,
    title: `Alles van ${sheet.name}`,
    language: 'nl-BE',
    date: sheet.madeAt,
  });
}

/** Only what is of this person. What others wrote is theirs, and is in the gazettes anyway. */
async function collectData(database: PrismaClient, userId: string) {
  const [
    user,
    families,
    accounts,
    messages,
    chatMessages,
    photos,
    translations,
    invitations,
    residentInvitations,
    gifts,
    payments,
    orders,
    reports,
    birthdays,
    sessions,
    activity,
    notifications,
  ] = await Promise.all([
    database.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        phone: true,
        preferredLocale: true,
        createdAt: true,
      },
    }),
    database.familyMember.findMany({
      where: { userId },
      select: {
        role: true,
        status: true,
        joinedAt: true,
        createdAt: true,
        families: { select: { name: true } },
      },
    }),
    database.tenantMembership.findMany({
      where: { userId },
      select: {
        role: true,
        status: true,
        createdAt: true,
        tenants: { select: { name: true, tenantType: true } },
      },
    }),
    database.message.findMany({
      where: { authorId: userId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        families: { select: { name: true } },
        messageType: true,
        body: true,
        sourceLocale: true,
        status: true,
        createdAt: true,
        submittedAt: true,
        messageMedia: {
          orderBy: { sortOrder: 'asc' },
          select: { mediaAssetId: true, caption: true },
        },
      },
    }),
    database.chatMessage.findMany({
      where: { authorId: userId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: {
        chatRooms: { select: { families: { select: { name: true } } } },
        body: true,
        attachmentMediaId: true,
        createdAt: true,
        editedAt: true,
      },
    }),
    database.mediaAsset.findMany({
      where: { uploadedBy: userId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, originalFilename: true, processingStatus: true, createdAt: true },
    }),
    database.messageTranslation.findMany({
      where: { messages: { authorId: userId, deletedAt: null }, status: 'ready' },
      select: { messageId: true, locale: true, translatedBody: true, createdAt: true },
    }),
    database.invitation.findMany({
      where: { createdBy: userId },
      select: { email: true, role: true, createdAt: true, acceptedAt: true },
    }),
    database.residentLinkInvitation.findMany({
      where: { createdBy: userId },
      select: { email: true, relationshipLabel: true, createdAt: true, acceptedAt: true },
    }),
    database.giftSubscription.findMany({
      where: { purchaserUserId: userId },
      select: {
        planCode: true,
        months: true,
        senderName: true,
        recipientName: true,
        recipientEmail: true,
        giftMessage: true,
        status: true,
        createdAt: true,
      },
    }),
    database.payment.findMany({
      where: { payerUserId: userId },
      orderBy: { createdAt: 'asc' },
      select: {
        purpose: true,
        planName: true,
        amountMinor: true,
        currency: true,
        status: true,
        receiptNumber: true,
        createdAt: true,
        paidAt: true,
        withdrawal: { select: { receivedAt: true, name: true, email: true, purchase: true } },
      },
    }),
    database.printOrder.findMany({
      where: { orderedBy: userId },
      orderBy: { createdAt: 'asc' },
      select: { number: true, copies: true, status: true, createdAt: true },
    }),
    database.chatReport.findMany({
      where: { reporterId: userId },
      select: { reason: true, note: true, createdAt: true, outcome: true },
    }),
    database.birthday.findMany({
      where: { createdBy: userId },
      orderBy: { createdAt: 'asc' },
      select: {
        families: { select: { name: true } },
        name: true,
        day: true,
        month: true,
        year: true,
        createdAt: true,
      },
    }),
    database.session.findMany({
      where: { userId },
      select: { createdAt: true, expiresAt: true, revokedAt: true },
    }),
    database.auditLog.findMany({
      where: { actorUserId: userId },
      orderBy: { id: 'asc' },
      select: { action: true, resourceType: true, createdAt: true },
    }),
    database.notificationPreference.findUnique({
      where: { userId },
      select: { closing: true, birthdays: true, messages: true, chat: true, gazette: true },
    }),
  ]);
  return {
    madeAt: new Date(),
    profile: user,
    families: families.map(({ families: { name }, ...row }) => ({ name, ...row })),
    accounts: accounts.map(({ tenants: { name, tenantType }, ...row }) => ({
      name,
      type: tenantType,
      ...row,
    })),
    messages: messages.map(({ families: { name }, messageMedia, ...row }) => ({
      family: name,
      ...row,
      photos: messageMedia.map(({ mediaAssetId, caption }) => ({ id: mediaAssetId, caption })),
    })),
    translations,
    chatMessages: chatMessages.map(({ chatRooms, attachmentMediaId, ...row }) => ({
      family: chatRooms.families.name,
      ...row,
      photo: attachmentMediaId,
    })),
    photos,
    invitations: [...invitations, ...residentInvitations],
    gifts,
    payments,
    printOrders: orders,
    chatReports: reports,
    birthdays: birthdays.map(({ families: { name: family }, ...row }) => ({ family, ...row })),
    sessions,
    activity,
    notifications: notifications ?? defaultNotificationPreferences,
  };
}
