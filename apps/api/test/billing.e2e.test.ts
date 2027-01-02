import { randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  Gift,
  GiftCheckout,
  GiftDetail,
  MockPaymentView,
  PaymentPage,
  PaymentView,
  PlanChoice,
  PlanList,
  PlanQuote,
  Receipt,
  SubscriptionOverview,
} from '@fgos/contracts';
import { hashGiftCode } from '@fgos/integrations';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const get = (by: AuthResponse, path: string) => api.call('GET', path, { token: by.accessToken });
const post = (by: AuthResponse, path: string, body: object = {}, key: string = randomUUID()) =>
  api.call('POST', path, {
    token: by.accessToken,
    body,
    headers: { 'idempotency-key': key },
  });

async function setUp(planCode: string | null = null) {
  const lotte = await api.register('Lotte');
  const family = await api.createFamily(lotte.accessToken, planCode);
  return { lotte, family, familyId: family.id };
}

const overview = async (by: AuthResponse, familyId: string) =>
  (await get(by, `/families/${familyId}/subscription`)).json<SubscriptionOverview>();

const choose = async (
  by: AuthResponse,
  familyId: string,
  planCode: string,
  interval = 'month',
): Promise<PlanChoice> => {
  const response = await post(by, `/families/${familyId}/subscription`, { planCode, interval });
  if (response.status !== 200) throw new Error(response.text);
  return response.json<PlanChoice>();
};

/** What somebody does on the page of the payment company. */
const finish = (paymentId: string | null, outcome = 'paid') =>
  api.call('POST', `/mock-payments/mock_${paymentId}`, { body: { outcome } });

async function buy(by: AuthResponse, familyId: string, planCode: string, interval = 'month') {
  const { paymentId } = await choose(by, familyId, planCode, interval);
  expect((await finish(paymentId)).status).toBe(200);
  return paymentId ?? '';
}

const present = {
  planCode: 'op-papier',
  months: 6,
  senderName: 'Lotte',
  recipientName: 'Oma Jeanne',
  message: 'Voor bij de koffie.',
  delivery: 'print',
};
async function buyGift(by: AuthResponse, wishes: object = {}): Promise<GiftDetail> {
  const response = await post(by, '/gifts', { ...present, ...wishes });
  const { giftId, paymentId } = response.json<GiftCheckout>();
  await finish(paymentId);
  return (await get(by, `/gifts/${giftId}`)).json<GiftDetail>();
}

const days = (count: number) => count * 24 * 60 * 60 * 1_000;

describe('Plans', () => {
  it('can be seen by everybody, with what a present costs', async () => {
    const list = (await api.call('GET', '/plans')).json<PlanList>();
    expect(list.currency).toBe('EUR');
    const paper = list.plans.find(({ code }) => code === 'op-papier');
    expect(paper?.monthMinor).toBe(1_295);
    expect(paper?.giftPrices).toContainEqual({ months: 6, amountMinor: 7_770 });
    expect(list.plans[0]?.giftPrices).toEqual([]);
  });

  it('start with the free one', async () => {
    const { lotte, familyId } = await setUp();
    expect(await overview(lotte, familyId)).toMatchObject({
      subscription: null,
      entitlements: { recipients: 1, printsPerMonth: 0 },
      usage: { recipients: 0, messages: 0, prints: 0 },
      canManage: true,
    });
  });
});

describe('A subscription', () => {
  it('starts after the payment, and gives a receipt', async () => {
    const { lotte, familyId } = await setUp();
    const choice = await choose(lotte, familyId, 'op-papier');
    expect(choice.effect).toBe('pay_now');
    expect(choice.checkoutUrl).toContain(`/proefbetaling/mock_${choice.paymentId}`);
    expect((await overview(lotte, familyId)).subscription).toBeNull();

    const page = await api.call('GET', `/mock-payments/mock_${choice.paymentId}`);
    expect(page.json<MockPaymentView>()).toMatchObject({
      amountMinor: 1_295,
      currency: 'EUR',
      status: 'pending',
      recurring: true,
    });
    await finish(choice.paymentId);

    const { subscription, entitlements } = await overview(lotte, familyId);
    expect(subscription).toMatchObject({
      planCode: 'op-papier',
      interval: 'month',
      status: 'active',
      renewal: { planCode: 'op-papier', amountMinor: 1_295 },
    });
    expect(entitlements.recipients).toBe(4);

    const payment = (await get(lotte, `/payments/${choice.paymentId}`)).json<PaymentView>();
    expect(payment).toMatchObject({ status: 'paid', checkoutUrl: null, purpose: 'start' });
    const receipt = (await get(lotte, `/payments/${choice.paymentId}/receipt`)).json<Receipt>();
    expect(receipt).toMatchObject({
      number: payment.receiptNumber,
      amountMinor: 1_295,
      vatMinor: 225,
      netMinor: 1_070,
      vatRateBasisPoints: 2_100,
      vatCountry: 'BE',
      buyer: { name: 'Lotte' },
    });
    expect(receipt.number).toMatch(/^\d{4}-\d{6}$/);
  });

  it('stores no card or bank data anywhere', async () => {
    const columns = await api.database.$queryRaw<{ name: string }[]>`
      SELECT table_name || '.' || column_name AS name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name ~* '(card|iban|cvc|cvv|pan$|bank|account_number)'`;
    expect(columns).toEqual([]);

    const { lotte, familyId } = await setUp();
    const { paymentId } = await choose(lotte, familyId, 'digitaal');
    const body = { outcome: 'paid', cardNumber: '4111111111111111' };
    await api.call('POST', `/mock-payments/mock_${paymentId}`, { body });
    const row = await api.database.payment.findUnique({ where: { id: paymentId ?? '' } });
    expect(JSON.stringify(row)).not.toContain('4111');
    expect(api.logs.join('')).not.toContain('4111111111111111');
  });

  it('comes once when the same message arrives many times', async () => {
    const { lotte, familyId } = await setUp();
    const paymentId = await buy(lotte, familyId, 'digitaal');
    const before = await api.database.subscription.findMany({ where: { familyId } });
    const messages = await Promise.all(
      Array.from({ length: 5 }, () =>
        api.call('POST', '/webhooks/payments/mock', { body: { id: `mock_${paymentId}` } }),
      ),
    );
    expect(messages.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    expect(await api.database.subscription.findMany({ where: { familyId } })).toEqual(before);
    expect(before).toHaveLength(1);
  });

  it('believes the payment company and not a message', async () => {
    const { lotte, familyId } = await setUp();
    const { paymentId } = await choose(lotte, familyId, 'digitaal');
    const body = { id: `mock_${paymentId}`, status: 'paid' };
    expect((await api.call('POST', '/webhooks/payments/mock', { body })).status).toBe(200);
    expect((await overview(lotte, familyId)).subscription).toBeNull();

    // Mollie sends a form.
    const form = await api.call('POST', '/webhooks/payments/mock', {
      body: `id=mock_${paymentId}`,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(form.status).toBe(200);

    const stranger = { id: `mock_${randomUUID()}` };
    const unknown = await api.call('POST', '/webhooks/payments/mock', { body: stranger });
    expect(unknown.status).toBe(200);
    const nonsense = await api.call('POST', '/webhooks/payments/mock', { body: { id: 7 } });
    expect(nonsense.status).toBe(400);
    expect((await api.call('POST', '/webhooks/payments/mollie', { body })).status).toBe(404);
  });

  it('does not start when the payment fails or is broken off', async () => {
    const { lotte, familyId } = await setUp();
    for (const outcome of ['failed', 'cancelled']) {
      const { paymentId } = await choose(lotte, familyId, 'digitaal');
      await finish(paymentId, outcome);
      const payment = (await get(lotte, `/payments/${paymentId}`)).json<PaymentView>();
      expect(payment.status).toBe(outcome);
      expect((await get(lotte, `/payments/${paymentId}/receipt`)).status).toBe(409);
    }
    expect((await overview(lotte, familyId)).subscription).toBeNull();
  });

  it('asks for one payment when the same button is pressed twice', async () => {
    const { lotte, familyId } = await setUp();
    const path = `/families/${familyId}/subscription`;
    const key = randomUUID();
    const body = { planCode: 'digitaal', interval: 'month' };
    const answers = await Promise.all([1, 2, 3].map(() => post(lotte, path, body, key)));
    const ids = answers.map((answer) => answer.json<PlanChoice>().paymentId);
    expect(new Set(ids).size).toBe(1);
    // Another tab gets the page that is open already.
    expect((await choose(lotte, familyId, 'digitaal')).paymentId).toBe(ids[0]);
    expect((await post(lotte, path, { ...body, interval: 'year' }, key)).status).toBe(409);
    expect(await api.database.payment.count({ where: { familyId } })).toBe(1);
    const without = await api.call('POST', path, { token: lotte.accessToken, body });
    expect(without.status).toBe(400);
  });

  it('becomes larger at once, for the price without what was left', async () => {
    const { lotte, familyId } = await setUp();
    await buy(lotte, familyId, 'op-papier');
    const query = '?planCode=hele-familie&interval=month';
    const path = `/families/${familyId}/subscription/quote${query}`;
    const quote = (await get(lotte, path)).json<PlanQuote>();
    expect(quote.effect).toBe('pay_now');
    expect(quote.creditMinor).toBeGreaterThan(1_290);
    expect(quote.amountMinor + quote.creditMinor).toBe(2_495);
    await buy(lotte, familyId, 'hele-familie');
    expect((await overview(lotte, familyId)).subscription?.planCode).toBe('hele-familie');
    expect(await api.database.subscription.count({ where: { familyId } })).toBe(1);
  });

  it('becomes smaller at the end of the period, and can change its mind', async () => {
    const { lotte, familyId } = await setUp();
    await buy(lotte, familyId, 'hele-familie');
    expect(await choose(lotte, familyId, 'digitaal')).toMatchObject({
      effect: 'later',
      checkoutUrl: null,
    });
    expect((await overview(lotte, familyId)).subscription).toMatchObject({
      planCode: 'hele-familie',
      renewal: { planCode: 'digitaal', amountMinor: 495 },
    });
    expect((await choose(lotte, familyId, 'hele-familie')).effect).toBe('keep');
    expect((await overview(lotte, familyId)).subscription?.renewal?.planCode).toBe('hele-familie');
    expect((await choose(lotte, familyId, 'hele-familie')).effect).toBe('none');
  });

  it('runs until its last day after it was cancelled', async () => {
    const { lotte, familyId } = await setUp();
    await buy(lotte, familyId, 'op-papier');
    const cancelled = await post(lotte, `/families/${familyId}/subscription/cancel`);
    expect(cancelled.json<SubscriptionOverview>()).toMatchObject({
      subscription: { status: 'active', renewal: null },
      entitlements: { recipients: 4 },
    });
    await api.database.subscription.updateMany({
      where: { familyId },
      data: {
        currentPeriodStart: new Date(Date.now() - days(31)),
        currentPeriodEnd: new Date(Date.now() - 1_000),
      },
    });
    // On time, also when the worker did not come by yet.
    expect(await overview(lotte, familyId)).toMatchObject({
      subscription: null,
      entitlements: { recipients: 1 },
    });
    await buy(lotte, familyId, 'digitaal');
    expect((await overview(lotte, familyId)).subscription?.planCode).toBe('digitaal');
  });

  it('can be paid again after a failed renewal', async () => {
    const { lotte, familyId } = await setUp();
    await buy(lotte, familyId, 'op-papier');
    const end = new Date(Date.now() - days(2));
    await api.database.subscription.updateMany({
      where: { familyId },
      data: {
        status: 'past_due',
        pastDueSince: end,
        failedAttempts: 1,
        currentPeriodStart: new Date(Date.now() - days(33)),
        currentPeriodEnd: end,
      },
    });
    const late = await overview(lotte, familyId);
    expect(late.subscription).toMatchObject({ status: 'past_due' });
    expect(late.subscription?.graceEndsAt).toBe(new Date(end.getTime() + days(14)).toISOString());
    expect(late.entitlements.recipients).toBe(4);
    await buy(lotte, familyId, 'op-papier');
    const { subscription } = await overview(lotte, familyId);
    expect(subscription).toMatchObject({ status: 'active', graceEndsAt: null });
    // The time since is not for free.
    expect(subscription?.currentPeriodStart).toBe(end.toISOString());
  });
});

describe('Who', () => {
  it('pays is the account, and the family only looks', async () => {
    const { lotte, familyId } = await setUp();
    const [karim, mia] = await Promise.all([api.register('Karim'), api.register('Mia')]);
    await api.addFamilyMember(familyId, karim.user.id, 'family_admin');
    await api.addFamilyMember(familyId, mia.user.id, 'reader');
    const paymentId = await buy(lotte, familyId, 'digitaal');
    for (const person of [karim, mia]) {
      expect(await overview(person, familyId)).toMatchObject({ canManage: false });
      const body = { planCode: 'op-papier', interval: 'month' };
      expect((await post(person, `/families/${familyId}/subscription`, body)).status).toBe(403);
      expect((await post(person, `/families/${familyId}/subscription/cancel`)).status).toBe(403);
      expect((await get(person, `/families/${familyId}/payments`)).status).toBe(403);
      expect((await get(person, `/payments/${paymentId}`)).status).toBe(404);
      expect((await get(person, `/payments/${paymentId}/receipt`)).status).toBe(404);
    }
    expect((await overview(karim, familyId)).canRedeem).toBe(true);
    expect((await overview(mia, familyId)).canRedeem).toBe(false);
  });

  it('is in another family or account sees nothing', async () => {
    const { lotte, familyId } = await setUp();
    const { lotte: sofie } = await setUp();
    const paymentId = await buy(lotte, familyId, 'digitaal');
    const gift = await buyGift(lotte);
    for (const path of [
      `/families/${familyId}/subscription`,
      `/families/${familyId}/subscription/quote?planCode=digitaal&interval=year`,
      `/families/${familyId}/payments`,
      `/payments/${paymentId}`,
      `/payments/${paymentId}/receipt`,
      `/gifts/${gift.id}`,
    ]) {
      expect((await get(sofie, path)).status, path).toBe(404);
      expect((await api.call('GET', path)).status, path).toBe(401);
    }
    const body = { planCode: 'op-papier', interval: 'month' };
    expect((await post(sofie, `/families/${familyId}/subscription`, body)).status).toBe(404);
    expect((await post(sofie, `/families/${familyId}/subscription/cancel`)).status).toBe(404);
    const redeem = { code: gift.code, familyId };
    expect((await post(sofie, '/gifts/redeem', redeem)).status).toBe(404);
  });

  it('manages the account without being in the family pays too', async () => {
    const { lotte, family, familyId } = await setUp();
    const nora = await api.register('Nora');
    await api.addMember(family.tenantId, nora.user.id, 'admin');
    await buy(nora, familyId, 'digitaal');
    const page = (await get(lotte, `/families/${familyId}/payments`)).json<PaymentPage>();
    expect(page.items).toMatchObject([{ status: 'paid', planName: 'Digitaal' }]);
  });
});

it('lists payments page by page, newest first', async () => {
  const { lotte, familyId } = await setUp();
  const first = await buy(lotte, familyId, 'digitaal');
  const second = await buy(lotte, familyId, 'op-papier');
  const path = `/families/${familyId}/payments?limit=1`;
  const page = (await get(lotte, path)).json<PaymentPage>();
  expect(page.items.map(({ id }) => id)).toEqual([second]);
  const next = (await get(lotte, `${path}&cursor=${page.nextCursor}`)).json<PaymentPage>();
  expect(next.items.map(({ id }) => id)).toEqual([first]);
  expect(next.nextCursor).toBeNull();
  const [a, b] = [next, page].map(({ items }) => items[0]?.receiptNumber ?? '');
  expect(a && b && a < b).toBe(true);
});

describe('A present', () => {
  it('is paid, printed with its code, and unpacked once', async () => {
    const { lotte: buyer } = await setUp();
    const { lotte: oma, familyId } = await setUp();
    const checkout = (await post(buyer, '/gifts', present)).json<GiftCheckout>();
    const before = (await get(buyer, `/gifts/${checkout.giftId}`)).json<GiftDetail>();
    expect(before).toMatchObject({ status: 'pending', code: null, amountMinor: 7_770 });
    await finish(checkout.paymentId);
    const gift = (await get(buyer, `/gifts/${checkout.giftId}`)).json<GiftDetail>();
    expect(gift.status).toBe('active');
    expect(gift.code).toMatch(/^([0-9A-Z]{4}-){3}[0-9A-Z]{4}$/);

    const typed = gift.code?.toLowerCase().replaceAll('-', ' ');
    const preview = await api.call('POST', '/gifts/preview', { body: { code: typed } });
    expect(preview.json()).toMatchObject({ senderName: 'Lotte', months: 6, planName: 'Op papier' });

    const [one, two] = await Promise.all(
      [1, 2].map(() => post(oma, '/gifts/redeem', { code: typed, familyId })),
    );
    expect([one?.status, two?.status].sort()).toEqual([200, 409]);
    const { subscription } = await overview(oma, familyId);
    expect(subscription).toMatchObject({ planCode: 'op-papier', interval: 'once', renewal: null });
    const length =
      Date.parse(subscription?.currentPeriodEnd ?? '') -
      Date.parse(subscription?.currentPeriodStart ?? '');
    expect(length).toBeGreaterThan(days(180));

    const after = (await get(buyer, `/gifts/${gift.id}`)).json<GiftDetail>();
    expect(after).toMatchObject({ status: 'redeemed', code: null });
    const again = await api.call('POST', '/gifts/preview', { body: { code: typed } });
    expect(again.status).toBe(409);
  });

  it('keeps its code out of the database and the log', async () => {
    const { lotte } = await setUp();
    const { id, code } = await buyGift(lotte);
    await api.call('POST', '/gifts/preview', { body: { code } });
    const row = await api.database.giftSubscription.findUniqueOrThrow({ where: { id } });
    expect(row.redeemTokenHash).toBe(hashGiftCode(code ?? ''));
    expect(JSON.stringify(row)).not.toContain(code);
    expect(api.logs.join('')).not.toContain(code);
  });

  it('expires', async () => {
    const { lotte, familyId } = await setUp();
    const { id, code } = await buyGift(lotte);
    await api.database.giftSubscription.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    expect((await post(lotte, '/gifts/redeem', { code, familyId })).status).toBe(410);
    expect((await get(lotte, `/gifts/${id}`)).json()).toMatchObject({
      status: 'expired',
      code: null,
    });
    expect((await overview(lotte, familyId)).subscription).toBeNull();
  });

  it('adds to the same plan, and waits for another one', async () => {
    const { lotte, familyId } = await setUp();
    await buy(lotte, familyId, 'digitaal');
    const { code } = await buyGift(lotte);
    expect((await post(lotte, '/gifts/redeem', { code, familyId })).status).toBe(409);
    await buy(lotte, familyId, 'op-papier');
    const before = await overview(lotte, familyId);
    const redeemed = await post(lotte, '/gifts/redeem', { code, familyId });
    const { subscription } = redeemed.json<SubscriptionOverview>();
    expect(subscription).toMatchObject({ interval: 'month', renewal: { amountMinor: 1_295 } });
    const added =
      Date.parse(subscription?.currentPeriodEnd ?? '') -
      Date.parse(before.subscription?.currentPeriodEnd ?? '');
    expect(added).toBeGreaterThan(days(180));
  });

  it('can be unpacked by an admin of the family, and by no other member', async () => {
    const { lotte, familyId } = await setUp();
    const [karim, mia] = await Promise.all([api.register('Karim'), api.register('Mia')]);
    await api.addFamilyMember(familyId, karim.user.id, 'family_admin');
    await api.addFamilyMember(familyId, mia.user.id, 'editor');
    const { code } = await buyGift(lotte);
    expect((await post(mia, '/gifts/redeem', { code, familyId })).status).toBe(404);
    expect((await post(karim, '/gifts/redeem', { code, familyId })).status).toBe(200);
  });

  it('refuses codes and wishes that cannot be', async () => {
    const { lotte, familyId } = await setUp();
    const code = 'AAAA-BBBB-CCCC-DDDD';
    expect((await post(lotte, '/gifts/redeem', { code, familyId })).status).toBe(404);
    expect((await api.call('POST', '/gifts/preview', { body: { code } })).status).toBe(404);
    for (const wrong of [
      { planCode: 'digitaal' },
      { months: 5 },
      { delivery: 'email' },
      { recipientName: ' ' },
    ]) {
      expect((await post(lotte, '/gifts', { ...present, ...wrong })).status).toBe(400);
    }
    const pending = (await post(lotte, '/gifts', present)).json<GiftCheckout>();
    expect(pending.checkoutUrl).toBeTruthy();
    const list = (await get(lotte, '/gifts')).json<{ items: Gift[] }>();
    expect(list.items).toMatchObject([{ id: pending.giftId, status: 'pending' }]);
  });
});

describe('The limits of a plan', () => {
  const oma = { displayName: 'Oma', deliveryMode: 'digital' };

  it('hold for recipients, also for two at once and for one that comes back', async () => {
    const { lotte, familyId } = await setUp();
    const path = `/families/${familyId}/recipients`;
    const answers = await Promise.all([1, 2, 3].map(() => post(lotte, path, oma)));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 402, 402]);
    const refused = answers.find(({ status }) => status === 402);
    expect(refused?.json()).toMatchObject({ error: { code: 'PAYMENT_REQUIRED' } });

    const { id } = answers.find(({ status }) => status === 201)?.json<{ id: string }>() ?? {};
    await api.call('DELETE', `/recipients/${id}`, { token: lotte.accessToken });
    expect((await post(lotte, path, oma)).status).toBe(201);
    const { updatedAt } = (await get(lotte, `/recipients/${id}`)).json<{ updatedAt: string }>();
    const back = () =>
      api.call('PATCH', `/recipients/${id}`, {
        token: lotte.accessToken,
        body: { updatedAt, status: 'active' },
      });
    expect((await back()).status).toBe(402);
    await buy(lotte, familyId, 'digitaal');
    expect((await back()).status).toBe(200);
  });

  it('hold for photos in a message', async () => {
    const { lotte, family, familyId } = await setUp();
    const mediaIds = await Promise.all(
      [1, 2, 3, 4].map(async () => {
        const id = randomUUID();
        await api.database.mediaAsset.create({
          data: {
            id,
            familyId,
            tenantId: family.tenantId,
            uploadedBy: lotte.user.id,
            storageKey: `media/${id}`,
            originalFilename: 'zee.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 10,
            processingStatus: 'ready',
            width: 800,
            height: 600,
            checksumSha256: 'x',
          },
        });
        return id;
      }),
    );
    const path = `/families/${familyId}/messages`;
    expect((await post(lotte, path, { body: 'Zee', mediaIds })).status).toBe(402);
    await buy(lotte, familyId, 'digitaal');
    expect((await post(lotte, path, { body: 'Zee', mediaIds })).status).toBe(201);
  });

  it('hold for messages in a month', async () => {
    const { lotte, family, familyId } = await setUp();
    const now = new Date();
    await api.database.message.createMany({
      data: Array.from({ length: 20 }, () => ({
        familyId,
        tenantId: family.tenantId,
        authorId: lotte.user.id,
        body: 'Dag',
        status: 'submitted',
        submittedAt: now,
      })),
    });
    const draft = await post(lotte, `/families/${familyId}/messages`, { body: 'Nog een' });
    const { id } = draft.json<{ id: string }>();
    expect((await post(lotte, `/messages/${id}/submit`)).status).toBe(402);
    expect((await overview(lotte, familyId)).usage.messages).toBe(20);
    await buy(lotte, familyId, 'digitaal');
    expect((await post(lotte, `/messages/${id}/submit`)).status).toBe(200);
  });

  it('hold for the kind and the number of gazettes', async () => {
    const { lotte, familyId } = await setUp();
    const person = await post(lotte, `/families/${familyId}/recipients`, oma);
    const recipientId = person.json<{ id: string }>().id;
    const make = (publicationType: string, month: string) =>
      post(lotte, `/families/${familyId}/editions`, {
        recipientId,
        publicationType,
        periodStart: `2026-${month}-01`,
        periodEnd: `2026-${month}-28`,
      });
    expect((await make('yearbook', '01')).status).toBe(402);
    const first = await make('gazette', '02');
    expect(first.status).toBe(201);
    expect((await make('gazette', '03')).status).toBe(402);
    // A gazette that was called off makes room.
    const { id } = first.json<{ id: string }>();
    await post(lotte, `/editions/${id}/cancel`);
    expect((await make('gazette', '03')).status).toBe(201);
    await buy(lotte, familyId, 'hele-familie');
    expect((await make('yearbook', '01')).status).toBe(201);
  });
});
