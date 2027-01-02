import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadWorkerEnv } from '@fgos/config';
import { untouchedPhoto } from '@fgos/contracts';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { mediaVariants, type MediaVariant, originalKey, variantKey } from '@fgos/domain';
import { MockEmailProvider, S3ObjectStorage } from '@fgos/integrations';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deleteAccount, deleteDueAccounts } from '../src/account-deletion.js';
import { exportData, type PrivacyServices } from '../src/data-export.js';
import { cleanUpMedia } from '../src/media.js';
import { applyRetention } from '../src/retention.js';
import { readZip } from './read-zip.js';

// A copy of somebody's data holds a sheet that a browser draws, and that takes long to start in CI.
vi.setConfig({ testTimeout: 30_000 });

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
const env = loadWorkerEnv();

let database: PrismaClient;
let email: MockEmailProvider;
let services: PrivacyServices;
const storage = S3ObjectStorage.fromEnv(env);
const DAY = 86_400_000;

beforeAll(() => {
  database = createDatabase(env.DATABASE_URL);
  email = new MockEmailProvider();
  services = {
    database,
    storage,
    email,
    appUrl: 'http://localhost:3000',
    periods: env,
    browserPath: env.PDF_BROWSER_PATH,
  };
});
afterAll(() => database.$disconnect());

const variants = Object.keys(mediaVariants) as MediaVariant[];

async function createUser(displayName: string) {
  return database.user.create({
    data: { email: `${randomUUID()}@voorbeeld.be`, displayName, passwordHash: 'x', phone: '0470' },
  });
}

async function createFamily(ownerId: string) {
  const tenant = await database.tenant.create({
    data: {
      name: 'Familie Peeters',
      slug: randomUUID(),
      tenantType: 'consumer',
      tenantMemberships: { create: { userId: ownerId, role: 'owner' } },
      families: {
        create: {
          name: 'Familie Peeters',
          slug: 'peeters',
          createdBy: ownerId,
          familyMembers: { create: { userId: ownerId, role: 'family_admin' } },
          chatRoom: { create: {} },
        },
      },
    },
    include: { families: { include: { chatRoom: true } } },
  });
  const [family] = tenant.families;
  if (!family?.chatRoom) throw new Error('The family was not made.');
  const recipient = await database.recipient.create({
    data: { tenantId: tenant.id, familyId: family.id, displayName: 'Oma Jeanne' },
  });
  return {
    tenantId: tenant.id,
    familyId: family.id,
    roomId: family.chatRoom.id,
    recipientId: recipient.id,
  };
}
type Family = Awaited<ReturnType<typeof createFamily>>;

async function createPhoto({ tenantId, familyId }: Family, uploadedBy: string) {
  const { id } = await database.mediaAsset.create({
    data: {
      tenantId,
      familyId,
      uploadedBy,
      storageKey: `media/${randomUUID()}`,
      originalFilename: 'strand.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 4,
      width: 1,
      height: 1,
      checksumSha256: 'x',
      processingStatus: 'ready',
    },
  });
  for (const variant of variants) {
    await storage.write(variantKey(id, variant), Buffer.from('foto'), 'image/jpeg');
  }
  return id;
}

/** Only once they are in use: the other tests clean up old photos that belong to nothing. */
const makePhotosOld = (uploadedBy: string) =>
  database.mediaAsset.updateMany({
    where: { uploadedBy },
    data: { createdAt: new Date(Date.now() - 2 * DAY) },
  });

async function createMessage(
  { tenantId, familyId }: Family,
  authorId: string,
  body: string,
  photoId?: string,
) {
  return database.message.create({
    data: {
      tenantId,
      familyId,
      authorId,
      body,
      status: 'submitted',
      submittedAt: new Date(),
      ...(photoId && { messageMedia: { create: { mediaAssetId: photoId } } }),
    },
  });
}

async function createEdition(
  { tenantId, familyId, recipientId }: Family,
  userId: string,
  messageId: string,
  approved: boolean,
) {
  const snapshot = { woorden: 'in de krant' };
  const edition = await database.edition.create({
    data: {
      tenantId,
      familyId,
      recipientId,
      publicationType: 'gazette',
      periodStart: new Date('2026-12-01'),
      periodEnd: new Date('2026-12-31'),
      createdBy: userId,
      contentSnapshot: snapshot,
      layoutSnapshot: snapshot,
      composedAt: new Date(),
      status: approved ? 'rendered' : 'review',
      ...(approved && { approvedAt: new Date(), approvedBy: userId }),
      editionMessages: { create: { messageId } },
    },
  });
  const storageKey = `editions/${edition.id}/digital_pdf-1.pdf`;
  await storage.write(storageKey, Buffer.from('%PDF'), 'application/pdf');
  await database.generatedDocument.create({
    data: {
      editionId: edition.id,
      documentType: 'digital_pdf',
      storageKey,
      checksumSha256: 'x',
      pageCount: 1,
      fileSizeBytes: 4,
      validationReport: {},
    },
  });
  return { id: edition.id, storageKey };
}

async function say({ roomId }: Family, authorId: string, body: string, photoId?: string) {
  const { lastRevision: number } = await database.chatRoom.update({
    where: { id: roomId },
    data: { lastRevision: { increment: 1 } },
  });
  return database.chatMessage.create({
    data: {
      roomId,
      authorId,
      body,
      sequence: number,
      revision: number,
      ...(photoId && { attachmentMediaId: photoId }),
    },
  });
}

const schedule = (userId: string, scheduledFor = new Date(Date.now() - 1_000)) =>
  database.dataRequest.create({
    data: { userId, kind: 'deletion', status: 'scheduled', scheduledFor },
  });

describe('a copy of your data', () => {
  it('holds what is yours and what you may read, and nothing of others', async () => {
    const [lotte, karim, other] = [
      await createUser('Lotte'),
      await createUser('Karim'),
      await createUser('Vreemde'),
    ];
    const family = await createFamily(lotte.id);
    await database.familyMember.create({
      data: { familyId: family.familyId, userId: karim.id, role: 'editor' },
    });
    const photo = await createPhoto(family, karim.id);
    const mine = await createMessage(family, karim.id, 'Van Karim zelf.', photo);
    const full = await createPhoto(family, karim.id);
    await database.mediaAsset.update({ where: { id: full }, data: { mimeType: 'image/png' } });
    await storage.write(originalKey(full), Buffer.from('helemaal'), 'image/png');
    await createMessage(family, lotte.id, 'Van Lotte.');
    await say(family, karim.id, 'Wie haalt oma op?');
    await say(family, lotte.id, 'Ik haal oma op.');
    const edition = await createEdition(family, lotte.id, mine.id, true);
    const draft = await createEdition(family, lotte.id, mine.id, false);
    const elsewhere = await createFamily(other.id);
    const foreign = await createEdition(
      elsewhere,
      other.id,
      (await createMessage(elsewhere, other.id, 'Elders.')).id,
      true,
    );

    const { id } = await database.dataRequest.create({
      data: { userId: karim.id, kind: 'export', status: 'queued' },
    });
    await exportData(services, id);
    const request = await database.dataRequest.findUniqueOrThrow({ where: { id } });
    expect(request.status).toBe('ready');
    const key = request.storageKey ?? '';
    expect(await storage.size(key)).toBe(Number(request.fileSizeBytes));
    const files = readZip(await storage.read(key));
    const names = [...files.keys()];
    expect(names).toHaveLength(6);
    expect(names).toContainEqual(expect.stringContaining(`${photo}.jpg`));
    const largest = names.find((name) => name.endsWith(`${full}.png`)) ?? '';
    expect(files.get(largest)?.toString()).toBe('helemaal');
    expect(names).toContainEqual(expect.stringContaining(`${edition.id}.pdf`));
    expect(names.join()).not.toMatch(new RegExp(`${draft.id}|${foreign.id}`));
    const text = files.get('gegevens.json')?.toString() ?? '';
    const data = JSON.parse(text) as { messages: unknown[]; chatMessages: unknown[] };
    expect(data).toMatchObject({
      profile: { email: karim.email },
      families: [{ name: 'Familie Peeters', role: 'editor' }],
      messages: [{ body: 'Van Karim zelf.', photos: [{ id: photo }] }],
      chatMessages: [{ body: 'Wie haalt oma op?' }],
      notifications: { messages: true, chat: false },
    });
    const page = files.get('lees-mij.html')?.toString() ?? '';
    expect(page).toContain('Van Karim zelf.');
    expect(page).toContain('Wie haalt oma op?');
    // Whatever it points at is in the ZIP, and nothing is somewhere else.
    const links = [...page.matchAll(/(?:href|src)="([^"]+)"/g)].map(([, link]) => link);
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) expect(names).toContain(link);
    expect(page).not.toMatch(/Van Lotte|Ik haal|<script/);
    expect(files.get('bewaarblad.pdf')?.subarray(0, 5).toString()).toBe('%PDF-');
    expect(text).not.toMatch(/Van Lotte|Ik haal|password|storageKey/i);
    expect(email.sent.at(-1)).toMatchObject({
      to: karim.email,
      subject: 'Je gegevens staan klaar',
    });

    // Another attempt changes nothing.
    await exportData(services, id);
    expect(await database.dataRequest.findUnique({ where: { id } })).toEqual(request);

    // And when its time is over, the file goes.
    await applyRetention(services, new Date(Date.now() + 8 * DAY - 1));
    expect(await database.dataRequest.findUnique({ where: { id } })).toMatchObject({
      status: 'expired',
      storageKey: null,
    });
    expect(await storage.size(key)).toBeUndefined();
  });

  it('leaves out a photo that is gone', async () => {
    const user = await createUser('Lotte');
    const family = await createFamily(user.id);
    const photo = await createPhoto(family, user.id);
    await storage.removeFolder(`media/${photo}/`);
    const { id } = await database.dataRequest.create({
      data: { userId: user.id, kind: 'export', status: 'queued' },
    });
    await exportData(services, id);
    const { storageKey } = await database.dataRequest.findUniqueOrThrow({ where: { id } });
    expect([...readZip(await storage.read(storageKey ?? '')).keys()]).toEqual([
      'gegevens.json',
      'lees-mij.html',
      'bewaarblad.pdf',
    ]);
  });
});

describe('the end of an account', () => {
  it('forgets the person, and leaves the gazettes of the family', async () => {
    const [lotte, karim] = [await createUser('Lotte'), await createUser('Karim')];
    const family = await createFamily(lotte.id);
    await database.familyMember.create({
      data: { familyId: family.familyId, userId: karim.id, role: 'editor' },
    });
    const phone = randomUUID();
    await database.session.create({
      data: {
        userId: karim.id,
        expiresAt: new Date(Date.now() + DAY),
        pushDevice: { create: { token: phone } },
      },
    });
    await database.notificationPreference.create({ data: { userId: karim.id, chat: true } });
    await database.pushNotification.create({ data: { userId: karim.id, subject: 'message:1' } });
    await database.accountToken.create({
      data: {
        userId: karim.id,
        purpose: 'confirm_email',
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + DAY),
      },
    });
    await database.closingReminder.create({
      data: { familyId: family.familyId, userId: karim.id, closesOn: new Date('2031-01-31') },
    });
    const photos = [
      await createPhoto(family, karim.id),
      await createPhoto(family, karim.id),
      await createPhoto(family, karim.id),
    ] as const;
    const printed = await createMessage(family, karim.id, 'Staat in de krant.', photos[0]);
    const loose = await createMessage(family, karim.id, 'Nog nergens.', photos[1]);
    const lottes = await createMessage(family, lotte.id, 'Van Lotte.');
    const approved = await createEdition(family, lotte.id, printed.id, true);
    await database.editionMedia.create({
      data: { editionId: approved.id, mediaAssetId: photos[0] },
    });
    const open = await createEdition(family, lotte.id, loose.id, false);
    await database.editionMedia.create({ data: { editionId: open.id, mediaAssetId: photos[1] } });
    await say(family, lotte.id, 'Dag Karim!');
    const chat = await say(family, karim.id, 'Dag Lotte!', photos[2]);
    // The printed photo was cut out of a larger one.
    const uncut = await createPhoto(family, karim.id);
    await database.mediaAsset.update({
      where: { id: photos[0] },
      data: { sourceMediaId: uncut, edit: untouchedPhoto },
    });
    await say(family, karim.id, 'Tot zondag.');
    await database.chatReport.create({
      data: {
        messageId: chat.id,
        reporterId: lotte.id,
        reason: 'other',
        reportedBody: 'Dag Lotte!',
      },
    });
    await database.subscription.create({
      data: {
        tenantId: family.tenantId,
        familyId: family.familyId,
        planCode: 'ruim',
        status: 'active',
        billingInterval: 'month',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * DAY),
        paidBy: karim.id,
        providerCustomerId: 'cst_karim',
      },
    });
    await database.invitation.create({
      data: {
        tenantId: family.tenantId,
        email: karim.email,
        role: 'viewer',
        tokenHash: randomUUID(),
        expiresAt: new Date(),
        createdBy: lotte.id,
      },
    });

    await makePhotosOld(karim.id);
    const { id } = await schedule(karim.id);
    await deleteDueAccounts(services);

    expect(await database.user.findUnique({ where: { id: karim.id } })).toMatchObject({
      displayName: 'Verwijderd account',
      email: `${karim.id}@deleted.invalid`,
      phone: null,
      passwordHash: null,
      status: 'deleted',
    });
    const left = { where: { userId: karim.id } };
    expect(await database.session.count(left)).toBe(0);
    expect(await database.pushDevice.count({ where: { token: phone } })).toBe(0);
    expect(await database.notificationPreference.count(left)).toBe(0);
    expect(await database.pushNotification.count(left)).toBe(0);
    expect(await database.familyMember.count(left)).toBe(0);
    expect(await database.invitation.count({ where: { email: karim.email } })).toBe(0);
    const body = async (messageId: string) =>
      (await database.message.findUniqueOrThrow({ where: { id: messageId } })).body;
    expect(await body(printed.id)).toBe('Staat in de krant.');
    expect(await body(loose.id)).toBe('');
    expect(await body(lottes.id)).toBe('Van Lotte.');
    const status = async (editionId: string) =>
      (await database.edition.findUniqueOrThrow({ where: { id: editionId } })).status;
    expect(await status(approved.id)).toBe('rendered');
    expect(await status(open.id)).toBe('cancelled');

    const room = await database.chatRoom.findUniqueOrThrow({
      where: { id: family.roomId },
      include: { chatMessages: { orderBy: { sequence: 'asc' } } },
    });
    expect(room.chatMessages.map((m) => [m.body, m.deletedAt !== null, m.revision])).toEqual([
      ['Dag Karim!', false, 1],
      ['', true, 4],
      ['', true, 5],
    ]);
    expect(room.lastRevision).toBe(5);
    expect(await database.chatReport.count({ where: { messageId: chat.id } })).toBe(0);
    expect(
      await database.subscription.findFirst({ where: { familyId: family.familyId } }),
    ).toMatchObject({ paidBy: null, providerCustomerId: null, status: 'active' });
    expect(await database.dataRequest.findUnique({ where: { id } })).toMatchObject({
      status: 'done',
    });
    expect(email.sent.at(-1)).toMatchObject({
      to: karim.email,
      subject: 'Je account is verwijderd',
    });
    // The photos are gone at once, except the one in the gazette.
    const kept = await Promise.all(photos.map((photo) => storage.size(variantKey(photo, 'print'))));
    expect(kept.map((size) => size !== undefined)).toEqual([true, false, false]);
    await cleanUpMedia({ database, storage });
    expect(await database.mediaAsset.count({ where: { id: uncut } })).toBe(0);
    expect(await storage.size(variantKey(uncut, 'print'))).toBeUndefined();
    expect(await database.mediaAsset.count({ where: { id: photos[0] } })).toBe(1);
    // A second worker finds nothing to do.
    const sent = email.sent.length;
    await deleteAccount(services, id);
    expect(email.sent).toHaveLength(sent);
  });

  it('takes along what nobody else is in, files too', async () => {
    const lotte = await createUser('Lotte');
    const family = await createFamily(lotte.id);
    const photo = await createPhoto(family, lotte.id);
    const message = await createMessage(family, lotte.id, 'Alleen van mij.', photo);
    const edition = await createEdition(family, lotte.id, message.id, true);
    await database.editionMedia.create({ data: { editionId: edition.id, mediaAssetId: photo } });
    await say(family, lotte.id, 'Hallo?');
    await database.printOrder.create({
      data: {
        editionId: edition.id,
        recipientId: family.recipientId,
        orderedBy: lotte.id,
        provider: 'mock',
        productionMode: 'external',
        idempotencyKey: randomUUID(),
        shippingAddressSnapshot: {},
      },
    });
    await database.auditLog.create({
      data: {
        tenantId: family.tenantId,
        actorUserId: lotte.id,
        action: 'family.created',
        resourceType: 'family',
        resourceId: family.familyId,
      },
    });
    const payment = await database.payment.create({
      data: {
        tenantId: family.tenantId,
        familyId: family.familyId,
        payerUserId: lotte.id,
        provider: 'mock',
        amountMinor: 495,
        status: 'failed',
        idempotencyKey: randomUUID(),
        purpose: 'start',
        planCode: 'ruim',
        planName: 'Ruim',
        billingInterval: 'month',
        months: 1,
        vatCountry: 'BE',
        vatRateBasisPoints: 2100,
        vatMinor: 86,
        providerCustomerId: 'cst_lotte',
      },
    });
    const { id } = await schedule(lotte.id);
    await deleteAccount(services, id);

    expect(await database.tenant.count({ where: { id: family.tenantId } })).toBe(0);
    expect(await database.message.count({ where: { id: message.id } })).toBe(0);
    expect(await storage.size(variantKey(photo, 'print'))).toBeUndefined();
    expect(await storage.size(edition.storageKey)).toBeUndefined();
    expect(await database.payment.findUnique({ where: { id: payment.id } })).toMatchObject({
      amountMinor: 495,
      tenantId: null,
      providerCustomerId: null,
    });
    const log = await database.auditLog.findFirst({ where: { resourceId: family.familyId } });
    expect(log?.tenantId).toBeNull();
  });

  it('waits for its day, and for somebody else in charge', async () => {
    const [lotte, karim] = [await createUser('Lotte'), await createUser('Karim')];
    const family = await createFamily(lotte.id);
    const later = await schedule(lotte.id, new Date(Date.now() + DAY));
    await deleteAccount(services, later.id);
    expect(await database.user.findUnique({ where: { id: lotte.id } })).toMatchObject({
      status: 'active',
    });
    await database.familyMember.create({
      data: { familyId: family.familyId, userId: karim.id, role: 'reader' },
    });
    await deleteAccount(services, later.id, new Date(Date.now() + 2 * DAY));
    expect(await database.user.findUnique({ where: { id: lotte.id } })).toMatchObject({
      status: 'active',
      email: lotte.email,
    });
    expect(await database.dataRequest.findUnique({ where: { id: later.id } })).toMatchObject({
      status: 'failed',
    });
    expect(email.sent.at(-1)?.subject).toBe('Je account kon nog niet weg');
  });
});

describe('what was kept long enough', () => {
  it('goes, and the rest stays', async () => {
    const lotte = await createUser('Lotte');
    const family = await createFamily(lotte.id);
    const old = new Date(Date.now() - 31 * DAY);
    const gone = { status: 'deleted', deletedAt: old };
    const [deleted, inGazette, fresh] = [
      await createMessage(family, lotte.id, 'Lang weg.'),
      await createMessage(family, lotte.id, 'Lang weg, maar gedrukt.'),
      await createMessage(family, lotte.id, 'Pas weg.'),
    ];
    await createEdition(family, lotte.id, inGazette.id, true);
    await database.message.updateMany({
      where: { id: { in: [deleted.id, inGazette.id] } },
      data: gone,
    });
    await database.message.update({
      where: { id: fresh.id },
      data: { ...gone, deletedAt: new Date() },
    });
    const thrownAway = await createEdition(family, lotte.id, fresh.id, false);
    await database.edition.update({
      where: { id: thrownAway.id },
      data: { status: 'cancelled', updatedAt: old },
    });
    const [chat, reported] = [
      await say(family, lotte.id, 'Oeps.'),
      await say(family, lotte.id, 'Gemeld.'),
    ];
    await database.chatMessage.updateMany({
      where: { id: { in: [chat.id, reported.id] } },
      data: { deletedAt: old },
    });
    await database.chatReport.create({
      data: { messageId: reported.id, reporterId: lotte.id, reason: 'other', reportedBody: 'x' },
    });
    const session = await database.session.create({
      data: { userId: lotte.id, expiresAt: old },
    });

    const link = (usedAt: Date | null, expiresAt: Date) =>
      database.accountToken.create({
        data: {
          userId: lotte.id,
          purpose: 'reset_password',
          tokenHash: randomUUID(),
          createdAt: new Date(expiresAt.getTime() - DAY),
          expiresAt,
          usedAt,
        },
      });
    const tomorrow = new Date(Date.now() + DAY);
    await database.pushNotification.createMany({
      data: [
        { userId: lotte.id, subject: 'message:oud', createdAt: old },
        { userId: lotte.id, subject: 'message:nieuw' },
      ],
    });
    const links = [await link(null, old), await link(old, tomorrow), await link(null, tomorrow)];
    const visitorId = randomUUID();
    const visit = { visitorId, kind: 'page', page: 'start' };
    await database.visitEvent.createMany({
      data: [
        { ...visit, createdAt: new Date(Date.now() - 401 * DAY) },
        { ...visit, createdAt: old },
      ],
    });

    const withdrawn = `${visitorId}@voorbeeld.be`;
    await database.withdrawal.createMany({
      data: [731, 729].map((age) => ({
        name: 'Lotte',
        email: withdrawn,
        purchase: `${age} dagen geleden`,
        byHand: true,
        receivedAt: new Date(Date.now() - age * DAY),
      })),
    });

    await applyRetention(services);

    const proofs = await database.withdrawal.findMany({ where: { email: withdrawn } });
    expect(proofs.map(({ purchase }) => purchase)).toEqual(['729 dagen geleden']);
    const told = await database.pushNotification.findMany({ where: { userId: lotte.id } });
    expect(told.map(({ subject }) => subject)).toEqual(['message:nieuw']);
    const left = await database.accountToken.findMany({ where: { userId: lotte.id } });
    expect(left.map(({ id }) => id)).toEqual([links[2]?.id]);
    expect(await database.visitEvent.count({ where: { visitorId } })).toBe(1);

    const text = async (id: string) => (await database.message.findUnique({ where: { id } }))?.body;
    expect(await text(deleted.id)).toBeUndefined();
    expect(await text(inGazette.id)).toBe('');
    expect(await text(fresh.id)).toBe('Pas weg.');
    expect(await database.edition.count({ where: { id: thrownAway.id } })).toBe(0);
    expect(await storage.size(thrownAway.storageKey)).toBeUndefined();
    const said = async (id: string) =>
      (await database.chatMessage.findUnique({ where: { id } }))?.body;
    expect(await said(chat.id)).toBe('');
    expect(await said(reported.id)).toBe('Gemeld.');
    expect(await database.session.count({ where: { id: session.id } })).toBe(0);
  });
});
