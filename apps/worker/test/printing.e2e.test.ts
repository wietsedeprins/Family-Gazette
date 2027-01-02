import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadWorkerEnv } from '@fgos/config';
import { createDatabase, type Prisma, type PrismaClient } from '@fgos/database';
import { SUBMIT_PRINT_ORDER, submitJobId } from '@fgos/domain';
import {
  InHousePrintProvider,
  MockEmailProvider,
  MockPrintProvider,
  type ObjectStorage,
  type PrintNews,
  type PrintProvider,
  PrintRejected,
  type PrintSubmission,
  S3ObjectStorage,
} from '@fgos/integrations';
import { Queue } from 'bullmq';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  findWaitingOrders,
  followPrintOrders,
  InvalidDocument,
  type PrintingServices,
  removeOldPackages,
  sendPrintNews,
  submitPrintOrder,
} from '../src/printing.js';
import { createPrintWorker } from '../src/printing-queue.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

const env = loadWorkerEnv();
let database: PrismaClient;
let storage: ObjectStorage;
let email: MockEmailProvider;
let outside: FakePrinter;
let services: PrintingServices;
let owner: { tenantId: string; familyId: string };
let userId: string;
let day = 0;
const pdf = Buffer.from('%PDF-1.7 proef');

/** A printing house that does what the test says. */
class FakePrinter implements PrintProvider {
  readonly code = 'external';
  readonly checkEveryMs = 15 * 60_000;
  readonly received: PrintSubmission[] = [];
  readonly cancelled: string[] = [];
  news: PrintNews | Error = { status: 'submitted' };
  onSubmit: () => Promise<void> = async () => {};

  async submit(order: PrintSubmission) {
    this.received.push(order);
    await this.onSubmit();
    return { providerOrderId: `P-${order.orderNumber}` };
  }
  async getStatus() {
    if (this.news instanceof Error) throw this.news;
    return this.news;
  }
  async cancel({ reference }: { reference: string }) {
    this.cancelled.push(reference);
  }
}

beforeAll(async () => {
  database = createDatabase(env.DATABASE_URL);
  storage = S3ObjectStorage.fromEnv(env);
  const user = await database.user.create({
    data: { email: `${randomUUID()}@voorbeeld.be`, displayName: 'Karim' },
  });
  userId = user.id;
  const tenant = await database.tenant.create({
    data: { name: 'Test', slug: randomUUID(), tenantType: 'consumer' },
  });
  const family = await database.family.create({
    data: { tenantId: tenant.id, name: 'Test', slug: 'test', createdBy: userId },
  });
  owner = { tenantId: tenant.id, familyId: family.id };
  await database.familyMember.create({
    data: { familyId: family.id, userId, role: 'editor' },
  });
});
beforeEach(async () => {
  // What an earlier test left behind is not news.
  await database.printOrder.updateMany({ where: { orderedBy: userId }, data: { notify: false } });
  email = new MockEmailProvider();
  outside = new FakePrinter();
  const providers = [outside, new InHousePrintProvider(storage), new MockPrintProvider()];
  services = {
    database,
    storage,
    email,
    appUrl: 'https://krant.example/',
    browserPath: env.PDF_BROWSER_PATH,
    providers: new Map(providers.map((provider) => [provider.code, provider])),
  };
});
afterAll(async () => {
  // Also proves that a whole family can go, orders included.
  await database.tenant.delete({ where: { id: owner.tenantId } });
  await database.user.delete({ where: { id: userId } });
  await database.$disconnect();
});

/** An order as it is after the API made it, for a file that exists. */
async function order(
  provider: 'external' | 'in_house' | 'mock',
  change: Partial<Prisma.PrintOrderUncheckedCreateInput> = {},
  file: Uint8Array = pdf,
) {
  const recipient = await database.recipient.create({ data: { ...owner, displayName: 'Oma' } });
  const moment = new Date(Date.UTC(2027, 0, (day += 1)));
  const storageKey = `editions/test/${randomUUID()}.pdf`;
  await storage.write(storageKey, file, 'application/pdf');
  const { id: editionId } = await database.edition.create({
    data: {
      ...owner,
      recipientId: recipient.id,
      publicationType: 'gazette',
      periodStart: moment,
      periodEnd: moment,
      status: 'queued_for_print',
      approvedAt: new Date(),
      approvedBy: userId,
      composedAt: new Date(),
      contentSnapshot: {},
      layoutSnapshot: {},
      createdBy: userId,
      generatedDocuments: {
        create: {
          documentType: 'print_pdf',
          storageKey,
          checksumSha256: createHash('sha256').update(pdf).digest('hex'),
          pageCount: 2,
          fileSizeBytes: pdf.length,
          validationReport: {},
        },
      },
    },
  });
  const { id } = await database.printOrder.create({
    data: {
      editionId,
      recipientId: recipient.id,
      orderedBy: userId,
      provider,
      productionMode: provider === 'in_house' ? 'in_house' : 'external',
      idempotencyKey: randomUUID(),
      shippingAddressSnapshot: {
        name: 'Jeanne Peeters',
        line1: 'Lindestraat 12',
        line2: '',
        postalCode: '9000',
        city: 'Gent',
        region: '',
        countryCode: 'BE',
      },
      ...change,
    },
  });
  return { id, editionId };
}
const stored = (id: string) => database.printOrder.findUniqueOrThrow({ where: { id } });
const change = (id: string, data: Prisma.PrintOrderUncheckedUpdateInput) =>
  database.printOrder.update({ where: { id }, data });
const mailTo = async () => {
  const user = await database.user.findUniqueOrThrow({ where: { id: userId } });
  return email.sent.filter(({ to }) => to === user.email);
};

it('hands an order to the printer outside, once', async () => {
  const { id } = await order('external', { copies: 3 });
  await submitPrintOrder(services, id);
  await submitPrintOrder(services, id);
  expect(outside.received).toMatchObject([
    { reference: `${id}-1`, copies: 3, pageCount: 2, address: { city: 'Gent' } },
  ]);
  const { number, submittedAt, ...made } = await stored(id);
  expect(made).toMatchObject({ status: 'submitted', providerOrderId: `P-${number}` });
  expect(submittedAt).not.toBeNull();
});

it('makes a package for our own people, and removes it when nobody needs it', async () => {
  const { id } = await order('in_house');
  await submitPrintOrder(services, id);
  const { status, packageKey } = await stored(id);
  expect(status).toBe('submitted');
  // The files in it are not compressed, so their names and headers can be read as they are.
  const files = Buffer.from(await storage.read(packageKey ?? '')).toString('latin1');
  expect(files).toMatch(/krant-\d+\/krant\.pdf/);
  expect(files).toMatch(/krant-\d+\/adresblad\.pdf%PDF-/);
  await removeOldPackages(services);
  expect((await stored(id)).packageKey).toBe(packageKey);
  await change(id, { status: 'delivered' });
  await removeOldPackages(services);
  expect((await stored(id)).packageKey).toBeNull();
  expect(await storage.size(packageKey ?? '')).toBeUndefined();
});

it('takes an order back that was cancelled while it was handed over', async () => {
  const { id } = await order('external');
  outside.onSubmit = async () => void (await change(id, { status: 'cancelled' }));
  await submitPrintOrder(services, id);
  expect(outside.cancelled).toEqual([`${id}-1`]);
  expect((await stored(id)).status).toBe('cancelled');
});

it('keeps what the printer told before it answered', async () => {
  const { id } = await order('external');
  outside.onSubmit = async () => void (await change(id, { status: 'printing' }));
  await submitPrintOrder(services, id);
  const { number, ...made } = await stored(id);
  expect(made).toMatchObject({ status: 'printing', providerOrderId: `P-${number}` });
  expect(outside.cancelled).toEqual([]);
});

it('never prints a file that is not the approved one', async () => {
  const { id } = await order('external', {}, Buffer.from('iets anders'));
  await expect(submitPrintOrder(services, id)).rejects.toThrow(InvalidDocument);
  expect(outside.received).toEqual([]);
});

it('follows an order until it is delivered', async () => {
  const { id, editionId } = await order('mock');
  await submitPrintOrder(services, id);
  const start = (await stored(id)).submittedAt?.getTime() ?? 0;
  services = {
    ...services,
    providers: new Map([['mock', new MockPrintProvider(() => start + minutes * 60_000)]]),
  };
  const seen: string[] = [];
  let minutes = 1;
  for (; minutes <= 4; minutes += 1) {
    await followPrintOrders(services, new Date(start + minutes * 60_000));
    seen.push((await stored(id)).status);
  }
  expect(seen).toEqual(['printing', 'printed', 'shipped', 'delivered']);
  expect((await stored(id)).carrier).toBe('Proefpost');
  const edition = await database.edition.findUniqueOrThrow({ where: { id: editionId } });
  expect(edition.status).toBe('delivered');
});

it('asks no more often than it should, and survives a printer that is away', async () => {
  const { id } = await order('external', { status: 'submitted', submittedAt: new Date() });
  const now = Date.now();
  const at = (minutes: number) => followPrintOrders(services, new Date(now + minutes * 60_000));
  outside.news = new Error('weg');
  await at(0);
  outside.news = { status: 'shipped' };
  await at(5);
  expect((await stored(id)).status).toBe('submitted');
  await at(15);
  expect((await stored(id)).status).toBe('shipped');
  outside.news = { status: 'printing' };
  await at(30);
  expect((await stored(id)).status).toBe('shipped');
});

it('mails who ordered when it leaves and when it arrives', async () => {
  const { id, editionId } = await order('external', { status: 'shipped' });
  const silent = await order('external', { status: 'shipped', notify: false });
  await Promise.all([sendPrintNews(services), sendPrintNews(services)]);
  await sendPrintNews(services);
  const [first, ...more] = await mailTo();
  expect(more).toEqual([]);
  expect(first?.subject).toBe('De krant voor Oma is onderweg');
  expect(first?.text).toContain(
    `https://krant.example/families/${owner.familyId}/kiosk/${editionId}?bestelling=${id}`,
  );
  expect(first?.text).not.toContain('Lindestraat');
  await change(id, { status: 'delivered' });
  await change(silent.id, { status: 'delivered' });
  await sendPrintNews(services);
  expect((await mailTo()).at(-1)?.subject).toBe('De krant voor Oma is aangekomen');
  expect(await mailTo()).toHaveLength(2);
});

it('tries the mail again when the mail server was away, and never mails who left', async () => {
  const { id } = await order('external', { status: 'shipped' });
  const broken = { send: () => Promise.reject(new Error('weg')) };
  await sendPrintNews({ ...services, email: broken });
  expect((await stored(id)).notifiedStatus).toBeNull();
  const member = { familyId_userId: { familyId: owner.familyId, userId } };
  await database.familyMember.update({ where: member, data: { status: 'removed' } });
  await sendPrintNews(services);
  expect(await mailTo()).toEqual([]);
  await database.familyMember.update({ where: member, data: { status: 'active' } });
});

it('finds orders that never reached the queue', async () => {
  const { id } = await order('external');
  const later = new Date(Date.now() + 3 * 60_000);
  const has = async (now?: Date) =>
    (await findWaitingOrders(services, now)).some((waiting) => waiting.id === id);
  expect(await has()).toBe(false);
  expect(await has(later)).toBe(true);
});

it('sets an order aside after the last attempt, or at once when the printer refuses', async () => {
  const name = `print-test-${randomUUID()}`;
  const queue = new Queue(name, { connection: { url: env.REDIS_URL } });
  const worker = createPrintWorker(env.REDIS_URL, services, name);
  const run = async (id: string, error: Error) => {
    outside.received.length = 0;
    outside.onSubmit = () => Promise.reject(error);
    const failed = new Promise<void>((resolve) => {
      worker.on('failed', (job) => {
        if (job?.data.orderId === id && job.finishedOn) resolve();
      });
    });
    await queue.add(
      SUBMIT_PRINT_ORDER,
      { orderId: id },
      { jobId: submitJobId(id, 1), attempts: 2, backoff: 10 },
    );
    await failed;
    const { status, failure } = await stored(id);
    return { status, failure, attempts: outside.received.length };
  };
  try {
    const away = await order('external');
    expect(await run(away.id, new Error('weg'))).toEqual({
      status: 'failed',
      failure: 'unavailable',
      attempts: 2,
    });
    const refused = await order('external');
    expect(await run(refused.id, new PrintRejected('nee'))).toEqual({
      status: 'failed',
      failure: 'rejected',
      attempts: 1,
    });
  } finally {
    await worker.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }
});
