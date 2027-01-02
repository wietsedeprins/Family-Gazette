import { randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  GiftCheckout,
  GiftDetail,
  PaymentView,
  PlanChoice,
  PurchasePage,
  SubscriptionOverview,
  Withdrawal,
} from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const get = (by: AuthResponse, path: string) => api.call('GET', path, { token: by.accessToken });
const post = (by: AuthResponse, path: string, body: object) =>
  api.call('POST', path, {
    token: by.accessToken,
    body,
    headers: { 'idempotency-key': randomUUID() },
  });
const finish = (paymentId: string | null) =>
  api.call('POST', `/mock-payments/mock_${paymentId}`, { body: { outcome: 'paid' } });

async function setUp(name = 'Lotte') {
  const person = await api.register(name);
  const { id: familyId } = await api.createFamily(person.accessToken, null);
  return { person, familyId };
}
async function buy(by: AuthResponse, familyId: string, planCode: string): Promise<PaymentView> {
  const choice = await post(by, `/families/${familyId}/subscription`, {
    planCode,
    interval: 'month',
  });
  const { paymentId } = choice.json<PlanChoice>();
  await finish(paymentId);
  return (await get(by, `/payments/${paymentId}`)).json<PaymentView>();
}
async function give(by: AuthResponse, planCode = 'op-papier'): Promise<GiftDetail> {
  const bought = await post(by, '/gifts', {
    planCode,
    months: 6,
    senderName: 'Lotte',
    recipientName: 'Oma Jeanne',
    delivery: 'print',
  });
  const { giftId, paymentId } = bought.json<GiftCheckout>();
  await finish(paymentId);
  return (await get(by, `/gifts/${giftId}`)).json<GiftDetail>();
}
const unpack = (by: AuthResponse, familyId: string, { code }: GiftDetail) =>
  post(by, '/gifts/redeem', { code, familyId });
const overview = async (by: AuthResponse, familyId: string) =>
  (await get(by, `/families/${familyId}/subscription`)).json<SubscriptionOverview>();
const purchases = async (by: AuthResponse) =>
  (await get(by, '/me/purchases?limit=20')).json<PurchasePage>().items;

const withdraw = (by: AuthResponse, purchase: string, email = by.user.email) =>
  api.call('POST', '/withdrawals', {
    token: by.accessToken,
    body: { name: 'Lotte Peeters', email, purchase },
  });
const stored = (email: string) => api.database.withdrawal.findMany({ where: { email } });

const day = 86_400_000;
const paidDaysAgo = (id: string, days: number) =>
  api.database.payment.update({
    where: { id },
    data: { paidAt: new Date(Date.now() - days * day) },
  });

describe('Withdrawing', () => {
  it('ends a new subscription at once, and promises all the money', async () => {
    const { person, familyId } = await setUp();
    const { email } = person.user;
    const { receiptNumber, id } = await buy(person, familyId, 'op-papier');
    const before = Date.now();
    const answer = await withdraw(person, `Bon ${receiptNumber}, op papier`, email.toUpperCase());
    expect(answer.status).toBe(200);
    const withdrawal = answer.json<Withdrawal>();
    expect(withdrawal).toMatchObject({
      email: email.toUpperCase(),
      purchase: `Bon ${receiptNumber}, op papier`,
      refund: { amountMinor: 1_295, currency: 'EUR' },
    });
    expect(Date.parse(withdrawal.receivedAt)).toBeGreaterThanOrEqual(before);
    expect((await overview(person, familyId)).subscription).toBeNull();
    expect(await stored(email)).toMatchObject([{ paymentId: id, byHand: false }]);
    expect(await purchases(person)).toMatchObject([
      { id, canWithdraw: false, withdrawnAt: withdrawal.receivedAt },
    ]);
    const [log] = await api.database.auditLog.findMany({ where: { resourceId: id } });
    expect(log).toMatchObject({ action: 'payment.withdrawn', actorUserId: person.user.id });
    expect(log?.metadata).toEqual({ undone: 'true' });
  });

  it('counts once, however often somebody presses', async () => {
    const { person, familyId } = await setUp();
    const { email } = person.user;
    const { receiptNumber } = await buy(person, familyId, 'op-papier');
    const all = await Promise.all([1, 2, 3].map(() => withdraw(person, receiptNumber ?? '')));
    const moments = all.map((one) => one.json<Withdrawal>().receivedAt);
    expect(new Set(moments).size).toBe(1);
    expect(await stored(email)).toHaveLength(1);
    await withdraw(person, 'dat abonnement');
    await withdraw(person, 'dat abonnement');
    expect(await stored(email)).toHaveLength(2);
  });

  it('puts back the plan of before after a change', async () => {
    const { person, familyId } = await setUp();
    const first = await buy(person, familyId, 'digitaal');
    await paidDaysAgo(first.id, 20);
    const was = await overview(person, familyId);
    const { receiptNumber } = await buy(person, familyId, 'op-papier');
    expect((await overview(person, familyId)).subscription?.planCode).toBe('op-papier');
    await withdraw(person, receiptNumber ?? '');
    const now = await overview(person, familyId);
    expect(now.subscription).toEqual(was.subscription);
    expect(now.entitlements).toEqual(was.entitlements);
  });

  it('leaves it to a person when more was bought on top', async () => {
    const { person, familyId } = await setUp();
    const first = await buy(person, familyId, 'digitaal');
    await buy(person, familyId, 'op-papier');
    const answer = await withdraw(person, first.receiptNumber ?? '');
    expect(answer.json<Withdrawal>().refund?.amountMinor).toBe(495);
    expect((await overview(person, familyId)).subscription?.planCode).toBe('op-papier');
    expect(await stored(person.user.email)).toMatchObject([{ paymentId: first.id, byHand: true }]);
  });

  it('makes the code of a present worthless', async () => {
    const { person } = await setUp();
    const other = await setUp('Emma');
    const gift = await give(person);
    const [purchase] = await purchases(person);
    expect(purchase).toMatchObject({ purpose: 'gift', forName: 'Oma Jeanne', canWithdraw: true });
    await withdraw(person, purchase?.receiptNumber ?? '');
    expect((await unpack(other.person, other.familyId, gift)).status).toBe(404);
    const after = (await get(person, `/gifts/${gift.id}`)).json<GiftDetail>();
    expect(after).toMatchObject({ status: 'void', code: null });
  });

  it('takes back a present that was unpacked, and nothing else', async () => {
    const { person } = await setUp();
    const fresh = await setUp('Emma');
    const paying = await setUp('Noor');
    await buy(paying.person, paying.familyId, 'op-papier');
    const was = (await overview(paying.person, paying.familyId)).subscription;
    for (const { person: who, familyId } of [fresh, paying]) {
      expect((await unpack(who, familyId, await give(person))).status).toBe(200);
      const [latest] = await purchases(person);
      await withdraw(person, latest?.receiptNumber ?? '');
    }
    expect((await overview(fresh.person, fresh.familyId)).subscription).toBeNull();
    expect((await overview(paying.person, paying.familyId)).subscription).toEqual(was);
  });

  it('keeps and confirms what it cannot find, and changes nothing', async () => {
    const { person, familyId } = await setUp();
    const other = await setUp('Emma');
    const payment = await buy(person, familyId, 'op-papier');
    const number = payment.receiptNumber ?? '';
    // Somebody else with the right number and address, no number, and after the days are over.
    const tries: [AuthResponse, string][] = [
      [other.person, number],
      [person, 'het abonnement van vorige week'],
    ];
    for (const [by, purchase] of tries) {
      const answer = await withdraw(by, purchase, person.user.email);
      expect(answer.status).toBe(200);
      expect(answer.json<Withdrawal>().refund).toBeNull();
    }
    await paidDaysAgo(payment.id, 16);
    expect((await withdraw(person, number)).json<Withdrawal>().refund).toBeNull();
    const rows = await stored(person.user.email);
    // The same words with the same address, within ten minutes, count as one.
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).toMatchObject({ paymentId: null, byHand: true });
    expect((await overview(person, familyId)).subscription?.status).toBe('active');
  });

  it('sends the proof where somebody asks for it', async () => {
    const { person, familyId } = await setUp();
    const email = `${randomUUID()}@voorbeeld.be`;
    const { receiptNumber, id } = await buy(person, familyId, 'op-papier');
    const answer = await withdraw(person, receiptNumber ?? '', email);
    expect(answer.json<Withdrawal>()).toMatchObject({ email, refund: { amountMinor: 1_295 } });
    expect(await stored(email)).toMatchObject([{ paymentId: id, byHand: false }]);
  });

  it('refuses who is not signed in, an empty form, and too many tries', async () => {
    const { person } = await setUp();
    const { email } = person.user;
    const body = { name: 'Lotte Peeters', email, purchase: '2027-000001' };
    expect((await api.call('POST', '/withdrawals', { body })).status).toBe(401);
    expect(await stored(email)).toEqual([]);
    expect((await withdraw(person, ' ')).status).toBe(400);
    expect((await withdraw(person, '2027-000001', 'geen adres')).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await withdraw(person, `2027-9${i}`)).status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(10);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('The list of purchases', () => {
  it('holds only what this person paid, in pages', async () => {
    const { person, familyId } = await setUp();
    const other = await setUp('Emma');
    const { id } = await buy(person, familyId, 'op-papier');
    await give(person);
    const first = (await get(person, '/me/purchases?limit=1')).json<PurchasePage>();
    expect(first.items).toMatchObject([{ purpose: 'gift' }]);
    const next = await get(person, `/me/purchases?limit=1&cursor=${first.nextCursor}`);
    expect(next.json<PurchasePage>()).toMatchObject({ items: [{ id }], nextCursor: null });
    expect(await purchases(other.person)).toEqual([]);
    expect((await get(other.person, `/me/purchases?cursor=${id}`)).status).toBe(400);
    expect((await api.call('GET', '/me/purchases')).status).toBe(401);
  });

  it('says when the days are over, and that a renewal has none', async () => {
    const { person, familyId } = await setUp();
    const { id } = await buy(person, familyId, 'op-papier');
    await paidDaysAgo(id, 15);
    expect(await purchases(person)).toMatchObject([{ canWithdraw: false, withdrawnAt: null }]);
    await api.database.payment.update({ where: { id }, data: { purpose: 'renewal' } });
    expect(await purchases(person)).toMatchObject([{ canWithdraw: false, lastDay: null }]);
  });
});
