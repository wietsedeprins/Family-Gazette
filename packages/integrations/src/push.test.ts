import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import {
  createPushProvider,
  ExpoPushProvider,
  MockPushProvider,
  type PushMessage,
} from './index.js';

let server: Server | undefined;
afterEach(() => server?.close());

interface Asked {
  path: string | undefined;
  authorization: string | undefined;
  body: unknown;
}
async function expo(answer: (body: unknown) => { status?: number; body: unknown }) {
  const asked: Asked[] = [];
  const made = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => parts.push(part));
    request.on('end', () => {
      const body: unknown = JSON.parse(Buffer.concat(parts).toString());
      asked.push({ path: request.url, authorization: request.headers.authorization, body });
      const { status = 200, body: text } = answer(body);
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(text));
    });
  });
  server = made;
  await new Promise<void>((resolve) => void made.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(made.address() as AddressInfo).port}`;
  return { asked, push: new ExpoPushProvider({ url, accessToken: 'een-lange-sleutel' }) };
}

const message = (to: string): PushMessage => ({
  to,
  title: 'Lotte hing iets aan de waslijn',
  body: 'Familie Peeters',
  data: { kind: 'messages' },
});

it('hands messages over and understands every answer', async () => {
  const { asked, push } = await expo(() => ({
    body: {
      data: [
        { status: 'ok', id: 'a' },
        { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
        { status: 'error', message: 'x', details: { error: 'MessageRateExceeded' } },
        { status: 'error', message: 'x', details: { error: 'MessageTooBig' } },
      ],
    },
  }));
  expect(await push.send(['1', '2', '3', '4'].map(message))).toEqual([
    { status: 'accepted', id: 'a' },
    { status: 'gone' },
    { status: 'retry' },
    { status: 'refused' },
  ]);
  expect(asked[0]).toMatchObject({ path: '/send', authorization: 'Bearer een-lange-sleutel' });
  expect(asked[0]?.body).toMatchObject([{ to: '1', sound: 'default' }, {}, {}, {}]);
});

it('sends a hundred at a time, and keeps what went through when the next part fails', async () => {
  let turn = 0;
  const { push } = await expo((body) =>
    ++turn === 1
      ? { body: { data: (body as unknown[]).map((_, at) => ({ status: 'ok', id: String(at) })) } }
      : { status: 503, body: {} },
  );
  const tickets = await push.send(Array.from({ length: 130 }, (_, at) => message(String(at))));
  expect(tickets.filter(({ status }) => status === 'accepted')).toHaveLength(100);
  expect(tickets.filter(({ status }) => status === 'retry')).toHaveLength(30);
});

it('reads receipts, and says nothing about what it sent when that fails', async () => {
  const { push } = await expo(() => ({
    body: {
      data: {
        a: { status: 'ok' },
        b: { status: 'error', details: { error: 'DeviceNotRegistered' } },
        c: { status: 'error', message: 'x' },
      },
    },
  }));
  expect([...(await push.receipts(['a', 'b', 'c', 'd']))]).toEqual([
    ['a', 'delivered'],
    ['b', 'gone'],
    ['c', 'refused'],
  ]);
  server?.close();
  const broken = await expo(() => ({ status: 401, body: {} }));
  await expect(broken.push.receipts(['a'])).rejects.toThrow('The push service answered 401.');
});

it('pretends by default, and can be off', async () => {
  const mock = createPushProvider({ PUSH_PROVIDER: 'mock' });
  expect(mock).toBeInstanceOf(MockPushProvider);
  expect(createPushProvider({ PUSH_PROVIDER: 'none' })).toBeUndefined();
  expect(createPushProvider({ PUSH_PROVIDER: 'expo' })).toBeInstanceOf(ExpoPushProvider);
});
