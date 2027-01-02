import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type CheckoutRequest,
  createPaymentProviders,
  giftCodeFor,
  hashGiftCode,
  MockPaymentProvider,
  MolliePaymentProvider,
  PaymentRejected,
} from './index.js';

const reference = '0b6f8a2c-4b1d-4c3e-9f70-2a5b6c7d8e9f';
const request: CheckoutRequest = {
  reference,
  amountMinor: 1_295,
  currency: 'EUR',
  description: 'Family Gazette Op papier, per maand',
  returnUrl: 'http://localhost:3000/betaling/1',
  customer: { id: null, name: 'Lotte', email: 'lotte@voorbeeld.be' },
};

function memory() {
  const rows = new Map<string, string>();
  return {
    rows,
    get: (key: string) => Promise.resolve(rows.get(key) ?? null),
    set: (key: string, value: string) => Promise.resolve(rows.set(key, value)),
  };
}

describe('The pretended payment company', () => {
  it('waits for a person, and listens to the first answer', async () => {
    const mock = new MockPaymentProvider(memory(), 'http://localhost:3000/');
    const checkout = await mock.createCheckout(request);
    expect(await mock.createCheckout(request)).toEqual(checkout);
    const { providerPaymentId: id, checkoutUrl } = checkout;
    expect(checkoutUrl).toBe(`http://localhost:3000/proefbetaling/mock_${reference}`);
    expect((await mock.getPayment(id))?.status).toBe('pending');
    await mock.complete(id, 'paid');
    await mock.complete(id, 'failed');
    expect(await mock.getPayment(id)).toMatchObject({
      status: 'paid',
      reference,
      amountMinor: 1_295,
    });
  });

  it('charges later, or refuses when that was asked', async () => {
    const mock = new MockPaymentProvider(memory(), 'http://localhost:3000');
    for (const [outcome, later] of [
      ['paid', 'paid'],
      ['paid_once', 'failed'],
    ] as const) {
      const first = await mock.createCheckout({ ...request, reference: outcome });
      await mock.complete(first.providerPaymentId, outcome);
      const providerCustomerId = first.providerCustomerId ?? '';
      const { providerPaymentId } = await mock.charge({
        ...request,
        reference: `${outcome}-2`,
        providerCustomerId,
      });
      expect((await mock.getPayment(providerPaymentId))?.status).toBe(later);
    }
  });

  it('gives back what was paid, once', async () => {
    const mock = new MockPaymentProvider(memory(), 'http://localhost:3000');
    const { providerPaymentId } = await mock.createCheckout(request);
    const refund = { ...request, reference: 'refund', providerPaymentId };
    await expect(mock.refund(refund)).rejects.toThrow(PaymentRejected);
    await mock.complete(providerPaymentId, 'paid');
    await expect(mock.refund({ ...refund, amountMinor: 1 })).rejects.toThrow(PaymentRejected);
    await mock.refund(refund);
    await mock.refund(refund);
    expect((await mock.getPayment(providerPaymentId))?.status).toBe('refunded');
  });

  it('closes a page after an hour, and holds no name or address', async () => {
    let now = 0;
    const store = memory();
    const mock = new MockPaymentProvider(store, 'http://localhost:3000', () => now);
    const { providerPaymentId } = await mock.createCheckout(request);
    now = 61 * 60_000;
    expect((await mock.getPayment(providerPaymentId))?.status).toBe('cancelled');
    expect([...store.rows.values()].join()).not.toMatch(/Lotte|voorbeeld/);
    expect(await mock.getPayment('mock_other')).toBeUndefined();
    expect(mock.readWebhook({ id: 'tr_1' })).toBeUndefined();
  });
});

describe('Mollie', () => {
  let server: Server;
  afterEach(() => server.close());

  interface Seen {
    method: string;
    path: string;
    key: string | undefined;
    authorization: string | undefined;
    body: Record<string, unknown>;
  }

  async function mollie(answers: Record<string, { status?: number; body?: object }>) {
    const seen: Seen[] = [];
    server = createServer((incoming, response) => {
      const chunks: Buffer[] = [];
      incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
      incoming.on('end', () => {
        const { method = '', url: path = '', headers } = incoming;
        const text = Buffer.concat(chunks).toString();
        seen.push({
          method,
          path,
          key: headers['idempotency-key']?.toString(),
          authorization: headers.authorization,
          body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
        });
        const { status = 200, body = {} } = answers[`${method} ${path}`] ?? { status: 500 };
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    const provider = new MolliePaymentProvider({
      apiKey: 'test_sleutel',
      webhookUrl: 'https://api.voorbeeld.be/webhook',
      baseUrl: `http://127.0.0.1:${port}`,
    });
    return { provider, seen };
  }
  const payment = {
    id: 'tr_7UhSN1zuXS',
    status: 'open',
    amount: { currency: 'EUR', value: '12.95' },
    customerId: 'cst_8wmqcHMN4U',
    metadata: { reference },
    _links: { checkout: { href: 'https://www.mollie.com/checkout/select/7UhSN1zuXS' } },
  };

  it('gives the whole amount back, and hears when that is refused', async () => {
    const path = `/payments/${payment.id}/refunds`;
    const { provider, seen } = await mollie({ [`POST ${path}`]: { status: 201, body: {} } });
    const refund = {
      reference: 'refund-1',
      providerPaymentId: payment.id,
      amountMinor: 1_295,
      currency: 'EUR',
      description: 'Herroeping 2027-000018',
    };
    await provider.refund(refund);
    expect(seen).toMatchObject([
      { path, key: 'refund-1', body: { amount: { currency: 'EUR', value: '12.95' } } },
    ]);
    server.close();
    const second = await mollie({ [`POST ${path}`]: { status: 422 } });
    await expect(second.provider.refund(refund)).rejects.toThrow(PaymentRejected);
  });

  it('opens a page for a new customer', async () => {
    const { provider, seen } = await mollie({
      'POST /customers': { status: 201, body: { id: 'cst_8wmqcHMN4U' } },
      'POST /payments': { status: 201, body: payment },
    });
    expect(await provider.createCheckout(request)).toEqual({
      providerPaymentId: payment.id,
      providerCustomerId: 'cst_8wmqcHMN4U',
      checkoutUrl: payment._links.checkout.href,
    });
    expect(seen[1]).toMatchObject({
      key: reference,
      authorization: 'Bearer test_sleutel',
      body: {
        amount: { currency: 'EUR', value: '12.95' },
        sequenceType: 'first',
        customerId: 'cst_8wmqcHMN4U',
        redirectUrl: request.returnUrl,
        webhookUrl: 'https://api.voorbeeld.be/webhook',
        metadata: { reference },
      },
    });
  });

  it('asks once for a present, without a customer', async () => {
    const { provider, seen } = await mollie({ 'POST /payments': { body: payment } });
    await provider.createCheckout({ ...request, amountMinor: 7_705, customer: null });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.body).toMatchObject({ sequenceType: 'oneoff', amount: { value: '77.05' } });
  });

  it('charges a customer again, and knows a refusal', async () => {
    const charge = { ...request, providerCustomerId: 'cst_8wmqcHMN4U' };
    const fine = await mollie({ 'POST /payments': { body: { ...payment, status: 'pending' } } });
    expect(await fine.provider.charge(charge)).toEqual({ providerPaymentId: payment.id });
    expect(fine.seen[0]?.body).toMatchObject({ sequenceType: 'recurring' });
    server.close();
    const refused = await mollie({ 'POST /payments': { status: 422 } });
    await expect(refused.provider.charge(charge)).rejects.toThrow(PaymentRejected);
    server.close();
    const away = await mollie({});
    await expect(away.provider.charge(charge)).rejects.toThrow('Mollie answered 500');
  });

  it.each([
    [{ status: 'open' }, 'pending'],
    [{ status: 'expired' }, 'cancelled'],
    [{ status: 'failed' }, 'failed'],
    [{ status: 'paid' }, 'paid'],
    [{ status: 'paid', amountRefunded: { currency: 'EUR', value: '5.00' } }, 'paid'],
    [{ status: 'paid', amountRefunded: { currency: 'EUR', value: '12.95' } }, 'refunded'],
    [{ status: 'paid', amountChargedBack: { currency: 'EUR', value: '12.95' } }, 'refunded'],
  ])('reads %o as %s', async (change, status) => {
    const path = `GET /payments/${payment.id}`;
    const { provider } = await mollie({ [path]: { body: { ...payment, ...change } } });
    expect(await provider.getPayment(payment.id)).toEqual({
      status,
      reference,
      amountMinor: 1_295,
      currency: 'EUR',
      providerCustomerId: 'cst_8wmqcHMN4U',
    });
  });

  it('takes only an id from a message', async () => {
    const { provider } = await mollie({ 'GET /payments/tr_gone': { status: 404 } });
    expect(provider.readWebhook({ id: 'tr_7UhSN1zuXS', status: 'paid' })).toBe('tr_7UhSN1zuXS');
    expect(provider.readWebhook({ id: '../customers' })).toBeUndefined();
    expect(await provider.getPayment('tr_gone')).toBeUndefined();
  });
});

it('has the mock everywhere but in production', () => {
  const env = {
    NODE_ENV: 'development',
    APP_URL: 'http://localhost:3000',
    API_URL: 'http://localhost:3001',
    MOLLIE_API_KEY: 'test_sleutel',
  };
  expect([...createPaymentProviders(env, memory()).keys()]).toEqual(['mock', 'mollie']);
  const production = createPaymentProviders({ ...env, NODE_ENV: 'production' }, memory());
  expect([...production.keys()]).toEqual(['mollie']);
});

it('gives each present its own code, that only we can make', () => {
  const code = giftCodeFor('a', 'geheim');
  expect(giftCodeFor('a', 'geheim')).toBe(code);
  expect(giftCodeFor('b', 'geheim')).not.toBe(code);
  expect(giftCodeFor('a', 'ander geheim')).not.toBe(code);
  expect(hashGiftCode(code)).toMatch(/^[\da-f]{64}$/);
});
