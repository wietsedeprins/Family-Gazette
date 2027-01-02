import { tenantPageSchema } from '@fgos/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiClient, type TokenStore } from './api-client';

const user = {
  id: '0cfc1717-89fe-4b31-bcd4-a20365376e9e',
  email: 'lotte@voorbeeld.be',
  displayName: 'Lotte',
  emailConfirmed: true,
  locale: 'nl-BE',
};
const emptyPage = { items: [], nextCursor: null };

/** A small API: knows one refresh token, and accepts only the newest access token. */
function setUp(refreshAnswer: 200 | 401 | 'offline') {
  let stored: string | null = 'refresh-1';
  let refreshes = 0;
  const store: TokenStore = {
    load: async () => stored,
    save: async (token) => void (stored = token),
    clear: async () => void (stored = null),
  };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/refresh')) {
      refreshes += 1;
      if (refreshAnswer === 'offline') throw new TypeError('Network request failed');
      if (refreshAnswer === 401) return new Response('{}', { status: 401 });
      const tokens = { accessToken: 'access-2', refreshToken: 'refresh-2' };
      return Response.json({ ...tokens, expiresIn: 900, user });
    }
    const { authorization } = init.headers as Record<string, string>;
    if (authorization !== 'Bearer access-2') return new Response('{}', { status: 401 });
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    if (url.endsWith('/auth/password-reset')) return new Response(null, { status: 202 });
    return Response.json(emptyPage);
  });
  const onSignedOut = vi.fn();
  const client = new ApiClient('http://api', store, onSignedOut);
  const list = () => client.request('/tenants', { schema: tenantPageSchema });
  return { list, client, onSignedOut, stored: () => stored, refreshes: () => refreshes };
}

afterEach(() => vi.unstubAllGlobals());

it('renews the session once for requests that start together', async () => {
  const { list, stored, refreshes } = setUp(200);
  const results = await Promise.all([list(), list(), list()]);
  expect(results).toEqual(Array(3).fill({ ok: true, data: emptyPage }));
  expect(refreshes()).toBe(1);
  expect(stored()).toBe('refresh-2');
});

it('asks the same again after renewing, under the same key', async () => {
  const { client } = setUp(200);
  const keys: unknown[] = [];
  const { fetch } = globalThis;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url.endsWith('/print-orders')) {
      keys.push((init.headers as Record<string, string>)['idempotency-key']);
      if (keys.length === 1) return Promise.resolve(new Response('{}', { status: 401 }));
    }
    return fetch(url, init);
  });
  const result = await client.request('/editions/1/print-orders', {
    method: 'POST',
    body: {},
    idempotencyKey: 'een-sleutel-van-de-app',
    schema: z.unknown(),
  });
  expect(result.ok).toBe(true);
  expect(keys).toEqual(['een-sleutel-van-de-app', 'een-sleutel-van-de-app']);
});

it('signs out when the API refuses the refresh token', async () => {
  const { list, stored, onSignedOut } = setUp(401);
  expect(await list()).toEqual({ ok: false, status: 401 });
  expect(stored()).toBeNull();
  expect(onSignedOut).toHaveBeenCalledOnce();
});

it('stays signed in without a connection', async () => {
  const { list, stored, onSignedOut } = setUp('offline');
  await list();
  expect(stored()).toBe('refresh-1');
  expect(onSignedOut).not.toHaveBeenCalled();
});

it('forgets the session on sign-out, even offline', async () => {
  const { client, stored } = setUp('offline');
  await client.signOut();
  expect(stored()).toBeNull();
});

it('accepts an answer without content', async () => {
  const { client } = setUp(200);
  const result = await client.request('/recipients/1', { method: 'DELETE', schema: z.undefined() });
  expect(result).toEqual({ ok: true, data: undefined });
  const later = await client.request('/auth/password-reset', {
    method: 'POST',
    body: {},
    schema: z.unknown(),
  });
  expect(later).toEqual({ ok: true, data: undefined });
});
