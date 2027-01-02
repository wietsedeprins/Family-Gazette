import { randomUUID } from 'node:crypto';
import { authResponseSchema, type AuthResponse, errorResponseSchema } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { password, randomAddress, TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const refresh = (refreshToken: string) =>
  api.call('POST', '/auth/refresh', { body: { refreshToken } });
const me = (token: string) => api.call('GET', '/me', { token });

describe('registration', () => {
  it('signs the new user in', async () => {
    const { accessToken, user } = await api.register('Oma Jeanne');
    expect((await me(accessToken)).json()).toEqual(user);
    expect(user).toMatchObject({ displayName: 'Oma Jeanne', locale: 'nl-BE' });
  });

  it('stores an Argon2id hash', async () => {
    const { user } = await api.register();
    const row = await api.database.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('refuses an address that is taken, whatever its capitals', async () => {
    const { user } = await api.register();
    const body = { email: user.email.toUpperCase(), password, displayName: 'Iemand' };
    expect((await api.call('POST', '/auth/register', { body })).status).toBe(409);
  });

  it('names the invalid fields without repeating their value', async () => {
    const body = { email: 'geen-adres', password: 'kort-geheim', displayName: ' ' };
    const response = await api.call('POST', '/auth/register', { body });
    expect(response.status).toBe(400);
    const { error } = errorResponseSchema.parse(response.json());
    expect(error.message).toBe('Invalid value for: email, password, displayName');
    expect(response.text).not.toContain('kort-geheim');
  });

  it('answers 400 to a missing or unreadable body', async () => {
    expect((await api.call('POST', '/auth/register')).status).toBe(400);
    const broken = await api.call('POST', '/auth/register', { body: '{"email":' });
    expect(broken.status).toBe(400);
    expect(errorResponseSchema.safeParse(broken.json()).success).toBe(true);
  });
});

describe('login', () => {
  const login = (email: string, secret: string, address?: string) =>
    api.call('POST', '/auth/login', {
      body: { email, password: secret },
      ...(address && { address }),
    });

  it('accepts the right password', async () => {
    const { user } = await api.register();
    const response = await login(user.email, password);
    expect(response.status).toBe(200);
    expect(authResponseSchema.parse(response.json()).user).toEqual(user);
  });

  it('gives an unknown address and a wrong password the same answer', async () => {
    const { user } = await api.register();
    const answers = await Promise.all([
      login(user.email, 'verkeerd-wachtwoord'),
      login(`${randomUUID()}@voorbeeld.be`, password),
    ]);
    const messages = answers.map(({ status, json }) => [
      status,
      json<{ error: { message: string } }>().error.message,
    ]);
    expect(messages[0]).toEqual([401, 'E-mail address or password is incorrect.']);
    expect(messages[1]).toEqual(messages[0]);
  });

  it('shuts out a disabled user everywhere at once', async () => {
    const { user, accessToken, refreshToken } = await api.register();
    await api.database.user.update({ where: { id: user.id }, data: { status: 'disabled' } });
    expect((await login(user.email, password)).status).toBe(401);
    expect((await me(accessToken)).status).toBe(401);
    expect((await refresh(refreshToken)).status).toBe(401);
  });

  it('stops repeated guesses at one account, without locking its owner out', async () => {
    const { user } = await api.register();
    // An address of its own, because counters in Redis outlive a run and are shared with other tests.
    const attacker = randomAddress();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      statuses.push((await login(user.email, 'gok-gok-gok-gok', attacker)).status);
    }
    expect(statuses).toEqual([...Array<number>(10).fill(401), 429]);
    expect((await login(user.email, password)).status).toBe(200);
  });
});

describe('sessions', () => {
  it('rotates the refresh token', async () => {
    const first = await api.register();
    const response = await refresh(first.refreshToken);
    expect(response.status).toBe(200);
    const second = response.json<AuthResponse>();
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect((await me(second.accessToken)).status).toBe(200);
    expect((await refresh(second.refreshToken)).status).toBe(200);
  });

  it('ends the session when a refresh token is used again later', async () => {
    const first = await api.register();
    const second = (await refresh(first.refreshToken)).json<AuthResponse>();
    await api.database.refreshToken.updateMany({
      where: { session: { userId: first.user.id }, usedAt: { not: null } },
      data: { usedAt: new Date(Date.now() - 11_000) },
    });
    expect((await refresh(first.refreshToken)).status).toBe(401);
    expect((await refresh(second.refreshToken)).status).toBe(401);
    expect((await me(second.accessToken)).status).toBe(401);
    const events = await api.database.auditLog.findMany({ where: { actorUserId: first.user.id } });
    expect(events.map(({ action }) => action)).toEqual(['session.reuse_detected']);
  });

  it('survives two refreshes at the same moment, as from two tabs', async () => {
    const { refreshToken } = await api.register();
    const answers = await Promise.all([refresh(refreshToken), refresh(refreshToken)]);
    for (const answer of answers) {
      expect(answer.status).toBe(200);
      const next = answer.json<AuthResponse>().refreshToken;
      expect((await refresh(next)).status).toBe(200);
    }
  });

  it('logs out one session and leaves the others', async () => {
    const phone = await api.register();
    const body = { email: phone.user.email, password };
    const laptop = (await api.call('POST', '/auth/login', { body })).json<AuthResponse>();
    expect((await api.call('POST', '/auth/logout', { token: phone.accessToken })).status).toBe(204);
    expect((await me(phone.accessToken)).status).toBe(401);
    expect((await refresh(phone.refreshToken)).status).toBe(401);
    expect((await me(laptop.accessToken)).status).toBe(200);
  });

  it('refuses an expired session', async () => {
    const { user, accessToken, refreshToken } = await api.register();
    const expiresAt = new Date(Date.now() - 1_000);
    await api.database.session.updateMany({ where: { userId: user.id }, data: { expiresAt } });
    expect((await me(accessToken)).status).toBe(401);
    expect((await refresh(refreshToken)).status).toBe(401);
  });

  it.each([
    ['none', undefined],
    ['nonsense', 'abc'],
  ])('refuses %s as a token', async (_, token) => {
    expect((await api.call('GET', '/me', { ...(token && { token }) })).status).toBe(401);
  });
});

it('updates the display name and locale of the profile', async () => {
  const { accessToken: token, user } = await api.register();
  const body = { displayName: 'Lotte P.', locale: 'fr-BE' };
  const response = await api.call('PATCH', '/me', { token, body });
  expect(response.json()).toEqual({ ...user, ...body });
  expect((await api.call('PATCH', '/me', { token, body: { status: 'active' } })).status).toBe(400);
});

it('never returns or logs a password, hash or token', async () => {
  const session = await api.register();
  const body = { email: session.user.email, password };
  const login = await api.call('POST', '/auth/login', { body });
  const rotated = (await refresh(session.refreshToken)).json<AuthResponse>();
  const profile = await me(rotated.accessToken);

  for (const text of [login.text, profile.text]) {
    expect(text).not.toContain(password);
    expect(text).not.toMatch(/argon2|password/i);
  }
  const logs = api.logs.join('');
  expect(logs).toContain('/api/v1/auth/login');
  for (const secret of [password, 'argon2', session.refreshToken, rotated.accessToken]) {
    expect(logs).not.toContain(secret);
  }
});
