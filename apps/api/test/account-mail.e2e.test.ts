import { randomUUID } from 'node:crypto';
import { userSchema } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { password, TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const newPassword = 'een-heel-nieuw-wachtwoord';
const ask = (email: string, address?: string) =>
  api.call('POST', '/auth/password-reset', { body: { email }, ...(address && { address }) });
const choose = (token: string, secret = newPassword) =>
  api.call('POST', '/auth/password-reset/confirm', { body: { token, password: secret } });
const confirm = (token: string) =>
  api.call('POST', '/auth/email-confirmation', { body: { token } });
const login = (email: string, secret: string) =>
  api.call('POST', '/auth/login', { body: { email, password: secret } });

/** Mails leave after the answer, so they are waited for. */
const tokenFor = (email: string, page: 'wachtwoord/nieuw' | 'bevestigen', nth = 1) =>
  vi.waitFor(() => {
    const links = api.mail.sent
      .filter(({ to }) => to === email)
      .flatMap(({ text }) => new RegExp(`/${page}#([\\w-]{43})`).exec(text)?.[1] ?? []);
    const token = links[nth - 1];
    if (!token) throw new Error('No mail yet.');
    return token;
  });

describe('a forgotten password', () => {
  it('is replaced with a link that works once, and ends every session', async () => {
    const { user, accessToken, refreshToken } = await api.register();
    expect((await ask(user.email.toUpperCase())).status).toBe(202);
    const token = await tokenFor(user.email, 'wachtwoord/nieuw');
    expect((await choose(token)).status).toBe(204);

    expect((await api.call('GET', '/me', { token: accessToken })).status).toBe(401);
    const refreshed = await api.call('POST', '/auth/refresh', { body: { refreshToken } });
    expect(refreshed.status).toBe(401);
    expect((await login(user.email, password)).status).toBe(401);
    const session = await login(user.email, newPassword);
    expect(session.status).toBe(200);
    expect(session.json()).toMatchObject({ user: { emailConfirmed: true } });

    expect((await choose(token, 'nog-een-ander-wachtwoord')).status).toBe(400);
    expect((await login(user.email, newPassword)).status).toBe(200);
    await vi.waitFor(() =>
      expect(api.mail.sent).toContainEqual(
        expect.objectContaining({ to: user.email, subject: 'Je wachtwoord is veranderd' }),
      ),
    );
  });

  it('gives the same answer for an address without an account, and sends nothing', async () => {
    const { user } = await api.register();
    const unknown = `${randomUUID()}@voorbeeld.be`;
    const [known, other] = [await ask(user.email), await ask(unknown)];
    expect([other.status, other.text]).toEqual([known.status, known.text]);
    await tokenFor(user.email, 'wachtwoord/nieuw');
    expect(api.mail.sent.some(({ to }) => to === unknown)).toBe(false);
  });

  it('sends nothing to a disabled account, and its earlier links stop', async () => {
    const { user } = await api.register();
    await ask(user.email);
    const token = await tokenFor(user.email, 'wachtwoord/nieuw');
    await api.database.user.update({ where: { id: user.id }, data: { status: 'disabled' } });
    expect((await choose(token)).status).toBe(400);
    const before = await api.database.accountToken.count({ where: { userId: user.id } });
    await ask(user.email);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await api.database.accountToken.count({ where: { userId: user.id } })).toBe(before);
  });

  it('stops all other links once one is used, and lets them expire', async () => {
    const { user } = await api.register();
    await ask(user.email);
    await ask(user.email);
    const [first, second] = [
      await tokenFor(user.email, 'wachtwoord/nieuw', 1),
      await tokenFor(user.email, 'wachtwoord/nieuw', 2),
    ];
    expect((await choose(first)).status).toBe(204);
    expect((await choose(second)).status).toBe(400);

    await ask(user.email);
    const third = await tokenFor(user.email, 'wachtwoord/nieuw', 3);
    await api.database.accountToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { createdAt: new Date(Date.now() - 7_200_000), expiresAt: new Date(Date.now() - 1) },
    });
    expect((await choose(third)).status).toBe(400);
  });

  it('refuses a short password and keeps the link', async () => {
    const { user } = await api.register();
    await ask(user.email);
    const token = await tokenFor(user.email, 'wachtwoord/nieuw');
    expect((await choose(token, 'kort')).status).toBe(400);
    expect((await choose(token)).status).toBe(204);
  });

  it('does not fill a mailbox, wherever it is asked from', async () => {
    const email = `${randomUUID()}@voorbeeld.be`;
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push((await ask(email)).status);
    expect(answers).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it('keeps tokens out of the database and the log', async () => {
    const { user } = await api.register();
    await ask(user.email);
    const token = await tokenFor(user.email, 'wachtwoord/nieuw');
    await choose(token);
    const rows = await api.database.accountToken.findMany({ where: { userId: user.id } });
    expect(JSON.stringify(rows)).not.toContain(token);
    const log = api.logs.join('');
    for (const secret of [token, newPassword, user.email]) expect(log).not.toContain(secret);
    const audit = await api.database.auditLog.findMany({ where: { resourceId: user.id } });
    expect(audit.map(({ action }) => action)).toEqual([
      'account.password_reset_asked',
      'account.password_reset',
    ]);
  });
});

describe('the e-mail address', () => {
  const me = async (token: string) =>
    userSchema.parse((await api.call('GET', '/me', { token })).json());

  it('is confirmed with the link of the mail, without signing in', async () => {
    const { user, accessToken } = await api.register();
    expect(user.emailConfirmed).toBe(false);
    const token = await tokenFor(user.email, 'bevestigen');
    expect((await confirm(token)).status).toBe(204);
    expect((await me(accessToken)).emailConfirmed).toBe(true);
    expect((await confirm(token)).status).toBe(400);
  });

  it('can be asked again until it is confirmed', async () => {
    const { user, accessToken } = await api.register();
    const again = () => api.call('POST', '/me/email-confirmation', { token: accessToken });
    expect((await again()).status).toBe(202);
    const second = await tokenFor(user.email, 'bevestigen', 2);
    expect((await confirm(second)).status).toBe(204);
    expect((await again()).status).toBe(202);
    const tokens = await api.database.accountToken.count({ where: { userId: user.id } });
    expect(tokens).toBe(2);
    expect((await api.call('POST', '/me/email-confirmation')).status).toBe(401);
  });

  it('does not take a link that was meant for a password, or the other way round', async () => {
    const { user } = await api.register();
    await ask(user.email);
    expect((await confirm(await tokenFor(user.email, 'wachtwoord/nieuw'))).status).toBe(400);
    expect((await choose(await tokenFor(user.email, 'bevestigen'))).status).toBe(400);
  });
});
