import { randomUUID } from 'node:crypto';
import { type AuthResponse, notificationPreferencesSchema } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { password, TestApi } from './support.js';

let api: TestApi;
let lotte: AuthResponse;
let karim: AuthResponse;
beforeAll(async () => {
  api = await TestApi.start();
  [lotte, karim] = [await api.register('Lotte'), await api.register('Karim')];
});
afterAll(() => api.close());

const standard = { closing: true, birthdays: true, messages: true, chat: false, gazette: true };
const read = async (token: string) =>
  notificationPreferencesSchema.parse(
    (await api.call('GET', '/me/notifications', { token })).json(),
  );
const phone = () => `ExponentPushToken[${randomUUID()}]`;
const register = (token: string, address: string) =>
  api.call('PUT', '/me/push-device', { token, body: { token: address } });
const owners = async (address: string) =>
  (
    await api.database.pushDevice.findMany({
      where: { token: address },
      select: { session: { select: { userId: true } } },
    })
  ).map(({ session }) => session.userId);

describe('what rings', () => {
  it('starts with everything but the chat, and is a choice of each person', async () => {
    expect(await read(lotte.accessToken)).toEqual(standard);
    const wishes = { ...standard, chat: true, birthdays: false };
    const answer = await api.call('PUT', '/me/notifications', {
      token: lotte.accessToken,
      body: wishes,
    });
    expect(answer.status).toBe(200);
    expect(answer.json()).toEqual(wishes);
    expect(await read(lotte.accessToken)).toEqual(wishes);
    expect(await read(karim.accessToken)).toEqual(standard);
  });

  it('refuses a stranger, half a choice, and somebody else in the body', async () => {
    expect((await api.call('GET', '/me/notifications')).status).toBe(401);
    expect((await api.call('PUT', '/me/notifications', { body: standard })).status).toBe(401);
    const put = (body: object) =>
      api.call('PUT', '/me/notifications', { token: karim.accessToken, body });
    expect((await put({ chat: true })).status).toBe(400);
    expect((await put({ ...standard, userId: lotte.user.id })).status).toBe(400);
  });
});

describe('a phone', () => {
  it('rings for whoever is signed in on it', async () => {
    const address = phone();
    expect((await register(lotte.accessToken, address)).status).toBe(204);
    expect((await register(lotte.accessToken, address)).status).toBe(204);
    expect(await owners(address)).toEqual([lotte.user.id]);
    // Karim borrows the phone. Nothing of Lotte rings there any more.
    expect((await register(karim.accessToken, address)).status).toBe(204);
    expect(await owners(address)).toEqual([karim.user.id]);
    // One session is one phone, also when the address changes.
    const other = phone();
    await register(karim.accessToken, other);
    expect(await owners(address)).toEqual([]);
    expect(await owners(other)).toEqual([karim.user.id]);
  });

  it('is only forgotten by its own session', async () => {
    const [own, others] = [phone(), phone()];
    const { email } = lotte.user;
    const login = await api.call('POST', '/auth/login', { body: { email, password } });
    const second = login.json<AuthResponse>();
    await register(lotte.accessToken, own);
    await register(second.accessToken, others);
    expect(
      (await api.call('DELETE', '/me/push-device', { token: second.accessToken })).status,
    ).toBe(204);
    expect(await owners(others)).toEqual([]);
    expect(await owners(own)).toEqual([lotte.user.id]);
  });

  it('needs a real address, and never shows up in the log', async () => {
    expect((await api.call('PUT', '/me/push-device', { body: { token: phone() } })).status).toBe(
      401,
    );
    expect((await register(lotte.accessToken, 'https://voorbeeld.be')).status).toBe(400);
    const address = phone();
    await register(lotte.accessToken, address);
    expect(api.logs.join('')).not.toContain(address.slice(18, -1));
  });
});
