import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createPrintProviders,
  ExternalPrintProvider,
  InHousePrintProvider,
  MockPrintProvider,
  type ObjectStorage,
  PrintRejected,
  type PrintSubmission,
  signPrintEvent,
} from './index.js';

const reference = '0b6f8a2c-4b1d-4c3e-9f70-2a5b6c7d8e9f-1';
const order: PrintSubmission = {
  reference,
  orderNumber: 1001,
  copies: 2,
  publicationType: 'gazette',
  pageCount: 4,
  address: {
    name: 'Jeanne Peeters',
    line1: 'Lindestraat 12',
    line2: '',
    postalCode: '9000',
    city: 'Gent',
    region: '',
    countryCode: 'BE',
  },
  document: { storageKey: 'a.pdf', checksumSha256: 'abc', file: new Uint8Array([1, 2, 3]) },
};

it('pretends to print, one step a minute', async () => {
  let now = Date.parse('2027-01-14T12:00:00Z');
  const provider = new MockPrintProvider(() => now);
  const submittedAt = new Date(now);
  const { providerOrderId } = await provider.submit(order);
  const seen: string[] = [];
  for (let minute = 0; minute < 6; minute += 1) {
    seen.push((await provider.getStatus({ reference, providerOrderId, submittedAt })).status);
    now += 60_000;
  }
  expect(seen).toEqual(['submitted', 'printing', 'printed', 'shipped', 'delivered', 'delivered']);
});

it('gives our own people the pages and the address in one package', async () => {
  const written = new Map<string, Uint8Array>();
  const provider = new InHousePrintProvider({
    write: async (key, body) => void written.set(key, body),
  });
  const { packageKey = '' } = await provider.submit(order);
  expect(packageKey).toMatch(
    /^print-orders\/0b6f8a2c-[\da-f-]{27}\/[\da-f-]{36}\/krant-1001\.zip$/,
  );
  const files = unzipSync(written.get(packageKey) ?? new Uint8Array());
  expect(files['krant-1001/krant.pdf']).toEqual(order.document.file);
  const sheet = strFromU8(files['krant-1001/adres.txt'] ?? new Uint8Array());
  expect(sheet.split('\r\n')).toEqual([
    'Bestelling 1001',
    'Krant, 4 bladzijden',
    'Aantal: 2',
    '',
    'Aan:',
    'Jeanne Peeters',
    'Lindestraat 12',
    '9000 Gent',
    'BE',
    '',
  ]);
});

describe('a printing house outside', () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  /** Answers every request the same, and remembers what came in. */
  async function printer(status: number, answer: object = {}) {
    const received: { method?: string; url?: string; headers: object; body: string }[] = [];
    server = createServer(async (request: IncomingMessage, response) => {
      let body = '';
      for await (const chunk of request) body += String(chunk);
      const { method = '', url = '', headers } = request;
      received.push({ method, url, headers, body });
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer));
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const provider = new ExternalPrintProvider(
      { url: `http://127.0.0.1:${port}/v1/`, apiKey: 'sleutel', webhookSecret: 'geheim' },
      { signDownload: async (key) => `https://opslag.example/${key}?handtekening` },
    );
    return { provider, received };
  }

  it('gets the order once, with an address to fetch the file', async () => {
    const { provider, received } = await printer(201, { id: 'P-77', extra: true });
    expect(await provider.submit(order)).toEqual({ providerOrderId: 'P-77' });
    expect(received[0]).toMatchObject({
      method: 'POST',
      url: '/v1/orders',
      headers: { authorization: 'Bearer sleutel', 'idempotency-key': reference },
    });
    expect(JSON.parse(received[0]?.body ?? '')).toEqual({
      reference,
      product: 'gazette',
      copies: 2,
      pageCount: 4,
      shippingAddress: order.address,
      document: { url: 'https://opslag.example/a.pdf?handtekening', sha256: 'abc' },
    });
  });

  it('can refuse for good or be away, and an error never repeats the address', async () => {
    const refusal = (await printer(422)).provider.submit(order);
    await expect(refusal).rejects.toThrow(PrintRejected);
    server?.close();
    const away = (await printer(503)).provider.submit(order);
    await expect(away).rejects.toThrow('The printer answered 503.');
    await expect(away).rejects.not.toThrow(PrintRejected);
    server?.close();
    await expect((await printer(201, { nummer: 1 })).provider.submit(order)).rejects.toThrow();
  });

  it('tells how far an order is, in words that we know', async () => {
    const tracking = { carrier: 'bpost', code: '123', url: 'https://track.example/123' };
    const asked = { reference, providerOrderId: 'P-77', submittedAt: new Date() };
    const { provider, received } = await printer(200, { status: 'shipped', tracking });
    expect(await provider.getStatus(asked)).toEqual({ status: 'shipped', tracking });
    expect(received[0]?.url).toBe(`/v1/orders/${reference}`);
    server?.close();
    const script = { status: 'shipped', tracking: { url: 'javascript:alert(1)' } };
    await expect((await printer(200, script)).provider.getStatus(asked)).rejects.toThrow();
  });

  it('may never have heard of an order that is taken back', async () => {
    await expect((await printer(404)).provider.cancel({ reference })).resolves.toBeUndefined();
    server?.close();
    await expect((await printer(409)).provider.cancel({ reference })).rejects.toThrow();
  });

  it('signs its messages', async () => {
    const { provider } = await printer(200);
    const now = new Date('2027-01-14T12:00:00Z');
    const body = Buffer.from(JSON.stringify({ id: 'e1', reference, status: 'printing' }));
    const signature = signPrintEvent(body, 'geheim', now);
    const expected = { eventId: 'e1', reference, status: 'printing' };
    const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

    expect(provider.readEvent(body, signature, later(4))).toEqual(expected);
    expect(provider.readEvent(body, signature, later(6))).toBeUndefined();
    expect(provider.readEvent(body, signature, later(-6))).toBeUndefined();
    expect(provider.readEvent(Buffer.from(`${body} `), signature, now)).toBeUndefined();
    expect(provider.readEvent(body, signPrintEvent(body, 'anders', now), now)).toBeUndefined();
    for (const wrong of ['', 'v1=abc', signature.replace('t=', 't=1'), `${signature}0`]) {
      expect(provider.readEvent(body, wrong, now)).toBeUndefined();
    }
    for (const text of ['geen json', '{}', '{"id":"e1","reference":"x","status":"kwijt"}']) {
      const odd = Buffer.from(text);
      expect(provider.readEvent(odd, signPrintEvent(odd, 'geheim', now), now)).toBeUndefined();
    }
  });
});

it('offers only the printers that can work here', () => {
  const storage = {} as ObjectStorage;
  const outside = {
    PRINT_API_URL: 'https://drukker.example',
    PRINT_API_KEY: 'k',
    PRINT_WEBHOOK_SECRET: 's',
  };
  const codes = (env: Parameters<typeof createPrintProviders>[0]) => [
    ...createPrintProviders(env, storage).keys(),
  ];
  expect(codes({ NODE_ENV: 'development' })).toEqual(['in_house', 'mock']);
  expect(codes({ NODE_ENV: 'production', ...outside })).toEqual(['in_house', 'external']);
});
