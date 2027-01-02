import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { defaultCatalogue, loadWorkerEnv } from '@fgos/config';
import {
  createDatabase,
  paymentData,
  type Prisma,
  type PrismaClient,
  settlePayment,
} from '@fgos/database';
import { findPlan, type PaymentStatus } from '@fgos/domain';
import {
  giftCodeFor,
  hashGiftCode,
  MockEmailProvider,
  MockPaymentProvider,
  type PaymentNews,
  type PaymentProvider,
  PaymentRejected,
  type PaymentRequest,
  type RefundRequest,
} from '@fgos/integrations';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { BillingServices } from '../src/billing.js';
import { round } from '../src/billing-queue.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
const env = loadWorkerEnv();

let database: PrismaClient;
let email: MockEmailProvider;
let company: FakeCompany;
let services: BillingServices;
let userId: string;
const testName = `Lotte ${randomUUID()}`;

/** Long ago, so the subscriptions of everybody else in this database are never due. */
const start = new Date('2020-01-31T10:00:00Z');
const at = (days: number, minutes = 0) =>
  new Date(Date.parse('2020-02-29T10:00:00Z') + days * 86_400_000 + minutes * 60_000);

/** A payment company that does what the test says. */
class FakeCompany implements PaymentProvider {
  readonly code = 'mollie';
  readonly charged: PaymentRequest[] = [];
  readonly payments = new Map<string, PaymentNews>();
  next: PaymentStatus | Error = 'paid';
  readonly refunded: RefundRequest[] = [];
  nextRefund: Error | undefined;

  createCheckout(): Promise<never> {
    return Promise.reject(new Error('Not used here.'));
  }
  async charge(request: PaymentRequest & { providerCustomerId: string }) {
    if (this.next instanceof Error) throw this.next;
    const providerPaymentId = `tr_${request.reference.replaceAll('-', '')}`;
    if (!this.payments.has(providerPaymentId)) {
      this.charged.push(request);
      this.payments.set(providerPaymentId, { ...request, status: this.next });
    }
    return { providerPaymentId };
  }
  async refund(request: RefundRequest) {
    if (this.nextRefund) throw this.nextRefund;
    this.refunded.push(request);
    const payment = this.payments.get(request.providerPaymentId);
    if (payment) this.payments.set(request.providerPaymentId, { ...payment, status: 'refunded' });
  }
  async getPayment(id: string) {
    return this.payments.get(id);
  }
  readWebhook(): undefined {
    return undefined;
  }
}

beforeAll(async () => {
  database = createDatabase(env.DATABASE_URL);
  const user = await database.user.create({
    data: { email: `${randomUUID()}@voorbeeld.be`, displayName: 'Lotte' },
  });
  userId = user.id;
});
beforeEach(async () => {
  // What an earlier test left behind is not due again.
  await cleanUp();
  email = new MockEmailProvider();
  company = new FakeCompany();
  const nothing = { get: () => Promise.resolve(null), set: () => Promise.resolve() };
  const mock = new MockPaymentProvider(nothing, 'http://localhost');
  services = {
    database,
    email,
    providers: new Map<PaymentProvider['code'], PaymentProvider>([
      ['mollie', company],
      ['mock', mock],
    ]),
    catalogue: defaultCatalogue,
    appUrl: 'http://localhost:3000/',
    giftCodeSecret: 'een-geheim-voor-de-cadeaucodes-in-de-test',
    office: 'kantoor@voorbeeld.be',
  };
});
const cleanUp = async () => {
  await database.withdrawal.deleteMany({ where: { name: testName } });
  await database.payment.deleteMany({ where: { payerUserId: userId } });
  await database.subscription.deleteMany({ where: { paidBy: userId } });
};
afterAll(async () => {
  await cleanUp();
  await database.$disconnect();
});

/** A family that pays each month since the 31st of January. */
async function family(change: Partial<Prisma.SubscriptionUncheckedCreateInput> = {}) {
  const tenant = await database.tenant.create({
    data: { name: 'Test', slug: randomUUID(), tenantType: 'consumer' },
  });
  const { id: familyId } = await database.family.create({
    data: { tenantId: tenant.id, name: 'Familie Peeters', slug: 'test', createdBy: userId },
  });
  const { id } = await database.subscription.create({
    data: {
      tenantId: tenant.id,
      familyId,
      planCode: 'op-papier',
      status: 'active',
      billingInterval: 'month',
      provider: 'mollie',
      providerCustomerId: 'cst_1',
      currentPeriodStart: start,
      currentPeriodEnd: at(0),
      periodAmountMinor: 1_295,
      anchorDay: 31,
      paidBy: userId,
      ...change,
    },
  });
  return {
    id,
    familyId,
    tenantId: tenant.id,
    now: () => database.subscription.findUniqueOrThrow({ where: { id } }),
    payments: () =>
      database.payment.findMany({ where: { familyId }, orderBy: { createdAt: 'asc' } }),
  };
}

it('renews a period once, and keeps the day of the month', async () => {
  const { now, payments } = await family();
  await round(services, at(0, -1));
  expect(company.charged).toEqual([]);
  await Promise.allSettled([round(services, at(0)), round(services, at(0))]);
  await round(services, at(0, 1));
  await round(services, at(0, 2));
  expect(company.charged).toMatchObject([{ amountMinor: 1_295, currency: 'EUR' }]);
  expect(await now()).toMatchObject({
    status: 'active',
    currentPeriodStart: at(0),
    currentPeriodEnd: new Date('2020-03-31T10:00:00Z'),
  });
  const [payment] = await payments();
  expect(payment).toMatchObject({ status: 'paid', purpose: 'renewal', vatMinor: 225 });
  expect(payment?.receiptNumber).toMatch(/^2020-\d{6}$/);
});

it('takes the plan that was chosen for the next period', async () => {
  const { now } = await family({ nextPlanCode: 'digitaal', nextInterval: 'year' });
  await round(services, at(0));
  await round(services, at(0, 1));
  expect(company.charged).toMatchObject([{ amountMinor: 4_950 }]);
  expect(await now()).toMatchObject({
    planCode: 'digitaal',
    billingInterval: 'year',
    nextPlanCode: null,
    currentPeriodEnd: new Date('2021-02-28T10:00:00Z'),
  });
});

it('is past due after a failure, tries twice more and then ends', async () => {
  const { now, payments } = await family();
  company.next = 'failed';
  await round(services, at(0));
  await round(services, at(0, 1));
  expect(await now()).toMatchObject({
    status: 'past_due',
    pastDueSince: at(0, 1),
    failedAttempts: 1,
    nextAttemptAt: at(3, 1),
  });
  const mails = email.sent.filter(({ subject }) => subject.includes('niet gelukt'));
  expect(mails).toHaveLength(1);
  expect(mails[0]?.text).toContain('14 maart 2020');

  await round(services, at(2));
  expect(company.charged).toHaveLength(1);
  for (const day of [3, 7]) {
    await round(services, at(day, 1));
    await round(services, at(day, 2));
  }
  expect(company.charged).toHaveLength(3);
  expect(await now()).toMatchObject({ failedAttempts: 3, nextAttemptAt: null });
  await round(services, at(13));
  expect((await now()).status).toBe('past_due');
  await round(services, at(14, 1));
  expect(await now()).toMatchObject({ status: 'expired', endedAt: at(14, 1), pastDueSince: null });
  await round(services, at(20));
  expect((await payments()).map(({ status }) => status)).toEqual(['failed', 'failed', 'failed']);
  expect(email.sent).toHaveLength(mails.length);
});

it('goes on as before when a second attempt works', async () => {
  const { now } = await family();
  company.next = 'failed';
  await round(services, at(0));
  await round(services, at(0, 1));
  company.next = 'paid';
  await round(services, at(3, 1));
  await round(services, at(3, 2));
  expect(await now()).toMatchObject({
    status: 'active',
    failedAttempts: 0,
    nextAttemptAt: null,
    currentPeriodEnd: new Date('2020-03-31T10:00:00Z'),
  });
});

it('counts a refused charge as a failure, and waits when the company is away', async () => {
  const { now, payments } = await family();
  company.next = new Error('Away');
  await expect(round(services, at(0))).rejects.toThrow('Away');
  expect((await now()).status).toBe('active');
  company.next = new PaymentRejected('No mandate');
  await round(services, at(0, 1));
  expect(await now()).toMatchObject({ status: 'past_due', failedAttempts: 1 });
  expect(await payments()).toHaveLength(1);
});

it('waits for a direct debit that takes days', async () => {
  const { now } = await family();
  company.next = 'pending';
  await round(services, at(0));
  await round(services, at(4));
  expect(company.charged).toHaveLength(1);
  expect((await now()).status).toBe('active');
  for (const [id, payment] of company.payments) {
    company.payments.set(id, { ...payment, status: 'paid' });
  }
  await round(services, at(5));
  expect((await now()).currentPeriodEnd).toEqual(new Date('2020-03-31T10:00:00Z'));
});

it('ends what was cancelled or given, and charges nobody for it', async () => {
  const cancelled = await family({ cancelAtPeriodEnd: true });
  const given = await family({ providerCustomerId: null, billingInterval: 'once' });
  const archived = await family();
  await database.family.update({
    where: { id: archived.familyId },
    data: { status: 'archived' },
  });
  await round(services, at(0, -1));
  expect((await cancelled.now()).status).toBe('active');
  await round(services, at(0));
  await round(services, at(0, 1));
  expect((await cancelled.now()).status).toBe('cancelled');
  expect((await given.now()).status).toBe('expired');
  expect((await archived.now()).status).toBe('cancelled');
  expect(company.charged).toEqual([]);
});

it('stops charging after money was given back', async () => {
  const { now, payments } = await family();
  await round(services, at(0));
  await round(services, at(0, 1));
  const report = { amountMinor: 1_295, currency: 'EUR', providerCustomerId: null } as const;
  const [mine] = await payments();
  if (mine?.status !== 'paid') throw new Error('Nothing was paid');
  const settle = (status: PaymentStatus, amountMinor = 1_295) =>
    database.$transaction((tx) =>
      settlePayment(tx, mine.id, { ...report, status, amountMinor }, services),
    );
  await expect(settle('refunded', 1)).rejects.toThrow('another amount');
  expect(await settle('refunded')).toBe(true);
  expect(await settle('refunded')).toBe(false);
  expect(await settle('paid')).toBe(false);
  expect(await now()).toMatchObject({ status: 'active', cancelAtPeriodEnd: true });
});

it('closes payments that never got a page', async () => {
  const { familyId, tenantId, payments, now } = await family({ currentPeriodEnd: at(60) });
  const plan = findPlan(defaultCatalogue, 'digitaal');
  if (!plan) throw new Error('No plan');
  await database.payment.create({
    data: {
      ...paymentData(defaultCatalogue, {
        plan,
        interval: 'month',
        months: 1,
        purpose: 'start',
        amountMinor: 495,
      }),
      familyId,
      tenantId,
      provider: 'mollie',
      idempotencyKey: randomUUID(),
      createdAt: at(0),
    },
  });
  await round(services, at(0, 59));
  expect(await payments()).toMatchObject([{ status: 'pending' }]);
  await round(services, at(0, 61));
  expect(await payments()).toMatchObject([{ status: 'cancelled' }]);
  expect((await now()).status).toBe('active');
});

it('mails a present once, with the code behind the #', async () => {
  const id = randomUUID();
  const code = giftCodeFor(id, services.giftCodeSecret);
  await database.giftSubscription.create({
    data: {
      id,
      purchaserUserId: userId,
      planCode: 'op-papier',
      months: 6,
      amountMinor: 7_770,
      currency: 'EUR',
      senderName: 'Lotte',
      recipientName: 'Oma Jeanne',
      giftMessage: 'Voor bij de koffie.',
      delivery: 'email',
      recipientEmail: 'oma@voorbeeld.be',
      redeemTokenHash: hashGiftCode(code),
      status: 'active',
      expiresAt: at(365),
      updatedAt: at(0),
    },
  });
  await Promise.all([round(services, at(0, 1)), round(services, at(0, 1))]);
  await round(services, at(0, 2));
  const [mail, ...rest] = email.sent.filter(({ to }) => to === 'oma@voorbeeld.be');
  expect(rest).toEqual([]);
  expect(mail?.text).toContain(`http://localhost:3000/cadeau#${code}`);
  expect(mail?.text).toContain('Voor bij de koffie.');
});

/** A month that was paid and then withdrawn from, as the API leaves it behind. */
async function withdrawn(change: { paymentId?: null; byHand?: boolean } = {}) {
  const {
    familyId,
    tenantId,
    id: subscriptionId,
    now,
  } = await family({ currentPeriodEnd: at(60) });
  const plan = findPlan(defaultCatalogue, 'op-papier');
  if (!plan) throw new Error('No plan');
  const id = randomUUID();
  const number = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  await database.payment.create({
    data: {
      ...paymentData(defaultCatalogue, {
        plan,
        interval: 'month',
        months: 1,
        purpose: 'start',
        amountMinor: 1_295,
      }),
      id,
      familyId,
      tenantId,
      subscriptionId,
      payerUserId: userId,
      provider: 'mollie',
      providerPaymentId: `tr_${id}`,
      idempotencyKey: id,
      status: 'paid',
      paidAt: at(0),
      receiptNumber: `1999-${number}`,
      createdAt: at(0),
    },
  });
  const facts = { reference: id, amountMinor: 1_295, currency: 'EUR', providerCustomerId: null };
  company.payments.set(`tr_${id}`, { ...facts, status: 'paid' });
  const row = await database.withdrawal.create({
    data: {
      name: testName,
      email: 'lotte@voorbeeld.be',
      purchase: `Bon 1999-${number}`,
      receivedAt: at(1),
      paymentId: id,
      byHand: false,
      ...change,
    },
  });
  return {
    subscription: now,
    payment: () => database.payment.findUniqueOrThrow({ where: { id } }),
    withdrawal: () => database.withdrawal.findUniqueOrThrow({ where: { id: row.id } }),
  };
}

it('mails the proof of a withdrawal once, and gives the money back once', async () => {
  const { payment, subscription } = await withdrawn();
  await Promise.all([round(services, at(1, 1)), round(services, at(1, 1))]);
  await round(services, at(1, 2));
  const [proof, ...rest] = email.sent;
  expect(rest).toEqual([]);
  expect(proof).toMatchObject({ to: 'lotte@voorbeeld.be' });
  expect(proof?.text).toContain('1 maart 2020 om 11.00 uur');
  expect(proof?.text).toContain('Bon 1999-');
  expect(proof?.text).toMatch(/12,95, ten laatste op 15 maart/);
  // Two workers can ask at the same moment: the company knows that it is the same refund.
  expect(new Set(company.refunded.map(({ reference }) => reference)).size).toBe(1);
  expect(company.refunded[0]).toMatchObject({ amountMinor: 1_295, currency: 'EUR' });
  expect((await payment()).status).toBe('refunded');
  // The API has put this one back already, so it goes on.
  expect(await subscription()).toMatchObject({ status: 'active', cancelAtPeriodEnd: false });
});

it('tries again when the payment company or the mail is away', async () => {
  const { payment, withdrawal } = await withdrawn();
  company.nextRefund = new Error('Away');
  const send = email.send.bind(email);
  email.send = () => Promise.reject(new Error('No mail'));
  await expect(round(services, at(1, 1))).rejects.toThrow('No mail');
  expect(await withdrawal()).toMatchObject({ acknowledgedAt: null, refundAskedAt: null });
  company.nextRefund = undefined;
  email.send = send;
  await round(services, at(1, 2));
  expect(email.sent).toHaveLength(1);
  expect((await payment()).status).toBe('refunded');
});

it('hands a refused refund to a person, unless the money was back already', async () => {
  const refused = await withdrawn();
  const done = await withdrawn();
  company.nextRefund = new PaymentRejected('Not possible');
  const { providerPaymentId } = await done.payment();
  const known = company.payments.get(providerPaymentId ?? '');
  if (!known) throw new Error('Not there');
  company.payments.set(providerPaymentId ?? '', { ...known, status: 'refunded' });
  await round(services, at(1, 1));
  await round(services, at(1, 2));
  expect(await refused.withdrawal()).toMatchObject({ byHand: true });
  expect(await done.withdrawal()).toMatchObject({ byHand: false, reviewMailedAt: null });
  const office = email.sent.filter(({ to }) => to === 'kantoor@voorbeeld.be');
  expect(office).toHaveLength(1);
  expect(office[0]?.text).toContain((await refused.payment()).receiptNumber);
});

it('asks a person to look up what was not found', async () => {
  const { payment } = await withdrawn({ paymentId: null, byHand: true });
  await round(services, at(1, 1));
  await round(services, at(1, 2));
  expect(email.sent.map(({ to }) => to)).toEqual(['lotte@voorbeeld.be', 'kantoor@voorbeeld.be']);
  expect(email.sent[0]?.text).toContain('We zoeken je aankoop op');
  expect(email.sent[1]).toMatchObject({ replyTo: 'lotte@voorbeeld.be' });
  expect((await payment()).status).toBe('paid');
  expect(company.refunded).toEqual([]);
});
