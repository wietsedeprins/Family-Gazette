import { createHash } from 'node:crypto';
import { shippingAddressSchema } from '@fgos/contracts';
import {
  advancePrintOrder,
  changePrintOrder,
  failPrintOrder,
  lockPrintOrder,
  type PrismaClient,
} from '@fgos/database';
import {
  type CancelPrintJob,
  notifiedStatuses,
  type PrintFailure,
  type PrintProviderCode,
  printReference,
  type PublicationType,
} from '@fgos/domain';
import {
  type EmailProvider,
  letter,
  type ObjectStorage,
  type PrintProviders,
} from '@fgos/integrations';
import { type AddressSheet, addressSheetHtml, addressSheetSpec } from '@fgos/publication';
import { draw } from './browser.js';
import { finishPdf } from './pdf.js';

export interface PrintingServices {
  database: PrismaClient;
  storage: ObjectStorage;
  providers: PrintProviders;
  email: EmailProvider;
  appUrl: string;
  /** The browser that draws the sheet with the address. */
  browserPath?: string | undefined;
}

/** Our own file is gone or damaged, so no printer can do anything with it. */
export class InvalidDocument extends Error {
  override name = 'InvalidDocument';
}

const providerOf = ({ providers }: PrintingServices, code: string) => {
  const provider = providers.get(code as PrintProviderCode);
  if (!provider) throw new Error(`The printer ${code} is not configured.`);
  return provider;
};

/** The page that goes on top of a parcel that our own people send. */
async function drawAddressSheet(
  sheet: AddressSheet,
  date: Date,
  browserPath: string | undefined,
): Promise<Uint8Array> {
  const { trimWidthMm: widthMm, trimHeightMm: heightMm } = addressSheetSpec;
  const html = addressSheetHtml(sheet);
  const { pdf } = await draw(
    { html, widthMm, heightMm, photo: () => Promise.resolve(undefined) },
    browserPath,
  );
  return finishPdf(pdf, {
    spec: addressSheetSpec,
    bleed: false,
    pageCount: 1,
    title: String(sheet.orderNumber),
    language: sheet.locale,
    date,
  });
}

const day = (date: Date) => date.toISOString().slice(0, 10);

/** Hands an order over. Safe to repeat: the printer knows the reference. */
export async function submitPrintOrder(services: PrintingServices, orderId: string): Promise<void> {
  const { database, storage } = services;
  const order = await database.printOrder.findUnique({
    where: { id: orderId },
    include: {
      recipients: { select: { displayName: true, preferredLocale: true } },
      editions: {
        select: {
          publicationType: true,
          periodStart: true,
          periodEnd: true,
          families: { select: { name: true } },
          generatedDocuments: { where: { documentType: 'print_pdf' } },
        },
      },
    },
  });
  if (order?.status !== 'queued') return;
  const provider = providerOf(services, order.provider);
  const [document] = order.editions.generatedDocuments;
  if (!document || (await storage.size(document.storageKey)) === undefined) {
    throw new InvalidDocument('There is no file for print.');
  }
  const file = await storage.read(document.storageKey);
  if (createHash('sha256').update(file).digest('hex') !== document.checksumSha256) {
    throw new InvalidDocument('The file for print is not what was approved.');
  }
  const reference = printReference(order.id, order.submission);
  const { editions: edition, recipients: recipient, number: orderNumber, copies } = order;
  const address = shippingAddressSchema.parse(order.shippingAddressSnapshot);
  const { providerOrderId, packageKey } = await provider.submit({
    reference,
    orderNumber,
    copies,
    // The database's check constraint guarantees this union.
    publicationType: edition.publicationType as PublicationType,
    pageCount: document.pageCount,
    address,
    document: { storageKey: document.storageKey, checksumSha256: document.checksumSha256, file },
    addressSheet: () =>
      drawAddressSheet(
        {
          orderNumber,
          copies,
          address,
          pageCount: document.pageCount,
          periodStart: day(edition.periodStart),
          periodEnd: day(edition.periodEnd),
          locale: recipient.preferredLocale,
          recipientName: recipient.displayName,
          familyName: edition.families.name,
        },
        order.createdAt,
        services.browserPath,
      ),
  });

  const outcome = await database.$transaction(async (tx) => {
    const current = await lockPrintOrder(tx, orderId);
    const ours = current?.provider === order.provider && current.submission === order.submission;
    if (!ours || current.status === 'cancelled') return 'taken back';
    const receipt = { providerOrderId, packageKey: packageKey ?? null };
    // The printer can have told that it started before we heard that it accepted.
    if (await advancePrintOrder(tx, current, 'submitted', receipt)) return 'kept';
    if (current.providerOrderId) return 'double';
    await changePrintOrder(tx, current, receipt);
    return 'kept';
  });
  if (outcome === 'taken back') await provider.cancel({ reference, providerOrderId });
  const unused = outcome === 'kept' ? order.packageKey : packageKey;
  if (unused) await storage.remove([unused]);
}

/** After the last attempt. Nothing happens to the order until a person looks at it. */
export async function setPrintOrderAside(
  { database }: PrintingServices,
  orderId: string,
  failure: PrintFailure,
): Promise<void> {
  await database.$transaction(async (tx) => {
    const order = await lockPrintOrder(tx, orderId);
    if (order?.status === 'queued') await failPrintOrder(tx, order, failure);
  });
}

export async function cancelAtPrinter(
  services: PrintingServices,
  { provider, reference, providerOrderId }: CancelPrintJob,
): Promise<void> {
  await providerOf(services, provider).cancel({ reference, providerOrderId });
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const BATCH = 50;

/** Asks the printers that do not tell everything by themselves how far their orders are. */
export async function followPrintOrders(
  { database, providers }: PrintingServices,
  now = new Date(),
): Promise<void> {
  for (const provider of providers.values()) {
    if (provider.checkEveryMs === null) continue;
    // Half a minute of slack, or a check every minute would skip every other one.
    const due = new Date(now.getTime() - provider.checkEveryMs + MINUTE / 2);
    const orders = await database.printOrder.findMany({
      where: {
        provider: provider.code,
        status: { in: ['submitted', 'printing', 'printed', 'shipped'] },
        OR: [{ checkedAt: null }, { checkedAt: { lte: due } }],
      },
      orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });
    for (const { id, submission, providerOrderId, submittedAt, createdAt } of orders) {
      await database.printOrder.update({ where: { id }, data: { checkedAt: now } });
      const reference = printReference(id, submission);
      const news = await provider
        .getStatus({ reference, providerOrderId, submittedAt: submittedAt ?? createdAt })
        // The next round asks again. One printer that is away must not stop the others.
        .catch(() => undefined);
      if (!news) continue;
      await database.$transaction(async (tx) => {
        const order = await lockPrintOrder(tx, id);
        if (order?.submission !== submission) return;
        if (news.status === 'failed') await failPrintOrder(tx, order, 'rejected');
        else await advancePrintOrder(tx, order, news.status, { tracking: news.tracking });
      });
    }
  }
}

const words = {
  shipped: {
    subject: (name: string) => `De krant voor ${name} is onderweg`,
    heading: 'De krant is vertrokken',
    intro: (name: string) => `De gedrukte krant voor ${name} is op weg naar de brievenbus.`,
  },
  delivered: {
    subject: (name: string) => `De krant voor ${name} is aangekomen`,
    heading: 'De krant is aangekomen',
    intro: (name: string) => `De gedrukte krant voor ${name} zit in de bus.`,
  },
};

/** Mails who ordered, for as long as they are still in the family. */
export async function sendPrintNews(
  { database, email, appUrl }: PrintingServices,
  now = new Date(),
): Promise<void> {
  const orders = await database.printOrder.findMany({
    where: {
      notify: true,
      status: { in: [...notifiedStatuses] },
      // An address that refuses mail is not tried for ever.
      updatedAt: { gt: new Date(now.getTime() - DAY) },
      OR: [
        { notifiedStatus: null },
        { notifiedStatus: { not: { equals: database.printOrder.fields.status } } },
      ],
    },
    take: BATCH,
    select: {
      id: true,
      status: true,
      notifiedStatus: true,
      recipients: { select: { displayName: true } },
      orderer: { select: { id: true, email: true, status: true } },
      editions: { select: { id: true, familyId: true } },
    },
  });
  for (const { id, status, notifiedStatus, recipients, orderer, editions } of orders) {
    // Whoever writes this down first is the one that sends it.
    const { count } = await database.printOrder.updateMany({
      where: { id, status, notifiedStatus },
      data: { notifiedStatus: status },
    });
    const { familyId } = editions;
    const member = await database.familyMember.count({
      where: { familyId, userId: orderer.id, status: 'active' },
    });
    if (count === 0 || member === 0 || orderer.status !== 'active') continue;
    const { subject, heading, intro } = words[status as keyof typeof words];
    try {
      await email.send(
        letter({
          to: orderer.email,
          subject: subject(recipients.displayName),
          heading,
          intro: intro(recipients.displayName),
          action: 'Volg de krant',
          link: `${appUrl.replace(/\/$/, '')}/families/${familyId}/kiosk/${editions.id}?bestelling=${id}`,
          closing: 'Je krijgt dit bericht omdat je de krant liet afdrukken.',
        }),
      );
    } catch {
      await database.printOrder.updateMany({
        where: { id, notifiedStatus: status },
        data: { notifiedStatus },
      });
    }
  }
}

/** A package holds a family's gazette and an address, so it goes as soon as nobody needs it. */
export async function removeOldPackages({ database, storage }: PrintingServices): Promise<void> {
  const orders = await database.printOrder.findMany({
    where: { packageKey: { not: null }, status: { in: ['delivered', 'cancelled'] } },
    select: { id: true, packageKey: true },
    take: BATCH,
  });
  for (const { id, packageKey } of orders) {
    if (packageKey) await storage.remove([packageKey]);
    await database.printOrder.update({ where: { id }, data: { packageKey: null } });
  }
}

/** A message this old is refused for its age alone. */
export async function forgetWebhookEvents(
  { database }: PrintingServices,
  now = new Date(),
): Promise<void> {
  await database.webhookEvent.deleteMany({
    where: { receivedAt: { lt: new Date(now.getTime() - 30 * DAY) } },
  });
}

/** Orders that got lost between the database and the queue. */
export const findWaitingOrders = (
  { database }: PrintingServices,
  now = new Date(),
): Promise<{ id: string; submission: number }[]> =>
  database.printOrder.findMany({
    where: { status: 'queued', updatedAt: { lt: new Date(now.getTime() - 2 * MINUTE) } },
    orderBy: { updatedAt: 'asc' },
    select: { id: true, submission: true },
    take: BATCH,
  });
