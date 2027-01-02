import { randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  Family,
  FamilyInvitationPage,
  FamilyPage,
  Recipient,
  RecipientPage,
  SentFamilyInvitation,
} from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const address = { line1: 'Lindestraat 12', postalCode: '9000', city: 'Gent' };
const oma = { displayName: 'Oma Jeanne', postalName: 'Jeanne Peeters', address };

/** A family with its admin, and one more member in the given role. */
async function familyWith(role = 'contributor') {
  const [admin, member] = await Promise.all([api.register('Lotte'), api.register('Karim')]);
  const { id: familyId, tenantId } = await api.createFamily(admin.accessToken);
  const memberId = await api.addFamilyMember(familyId, member.user.id, role);
  const rows = await api.database.familyMember.findMany({ where: { familyId } });
  const adminMemberId = rows.find(({ userId }) => userId === admin.user.id)?.id ?? '';
  return { admin, member, familyId, tenantId, memberId, adminMemberId };
}

async function addRecipient(by: AuthResponse, familyId: string, body: object = oma) {
  const path = `/families/${familyId}/recipients`;
  const response = await api.call('POST', path, { token: by.accessToken, body });
  expect(response.status).toBe(201);
  return response.json<Recipient>();
}

const invite = (by: AuthResponse, familyId: string, email: string, role = 'contributor') =>
  api.call('POST', `/families/${familyId}/invitations`, {
    token: by.accessToken,
    body: { email, role },
  });

const accept = (user: AuthResponse, token: string) =>
  api.call('POST', '/family-invitations/accept', { token: user.accessToken, body: { token } });

const lastActions = async (tenantId: string, count: number) =>
  (
    await api.database.auditLog.findMany({
      where: { tenantId },
      orderBy: { id: 'desc' },
      take: count,
    })
  )
    .reverse()
    .map(({ action, metadata }) => [action, metadata]);

describe('families', () => {
  it('belong to one person several times over, page by page', async () => {
    const [lotte, other] = await Promise.all([api.register(), api.register()]);
    const first = await api.createFamily(lotte.accessToken);
    const invited = await api.createFamily(other.accessToken);
    await api.addFamilyMember(invited.id, lotte.user.id, 'reader');
    const body = { tenantId: first.tenantId, name: 'De neven' };
    const token = lotte.accessToken;
    const created = await api.call('POST', '/families', { token, body });
    expect(created.json()).toMatchObject({
      name: 'De neven',
      role: 'family_admin',
      status: 'active',
      timezone: 'Europe/Brussels',
      createdAt: expect.any(String) as string,
    });

    const page = (await api.call('GET', '/families?limit=2', { token })).json<FamilyPage>();
    const path = `/families?limit=2&cursor=${page.nextCursor}`;
    const rest = (await api.call('GET', path, { token })).json<FamilyPage>();
    const seen = [...page.items, ...rest.items].map(({ id, role }) => [id, role]);
    expect(Object.fromEntries(seen)).toEqual({
      [first.id]: 'family_admin',
      [invited.id]: 'reader',
      [created.json<Family>().id]: 'family_admin',
    });
    expect(rest.nextCursor).toBeNull();
  });

  it('can only be opened by a manager of a family account', async () => {
    const [owner, outsider, member] = await Promise.all([1, 2, 3].map(() => api.register()));
    if (!owner || !outsider || !member) throw new Error('unreachable');
    const create = async (by: AuthResponse, tenantId: string) =>
      (
        await api.call('POST', '/families', {
          token: by.accessToken,
          body: { tenantId, name: 'De neven' },
        })
      ).status;
    const tenantId = await api.createTenant(owner.accessToken);
    await api.addMember(tenantId, member.user.id, 'editor');
    expect(await create(outsider, tenantId)).toBe(404);
    expect(await create(member, tenantId)).toBe(403);
    const care = await api.createTenant(owner.accessToken, 'care_organization');
    expect(await create(owner, care)).toBe(400);
  });

  it('refuse an edit that started from an old version', async () => {
    const { admin, familyId, tenantId } = await familyWith();
    const token = admin.accessToken;
    const path = `/families/${familyId}`;
    const { updatedAt } = (await api.call('GET', path, { token })).json<Family>();
    const change = (name: string) => api.call('PATCH', path, { token, body: { updatedAt, name } });
    expect((await change('Familie Peeters-Dubois')).json()).toMatchObject({
      name: 'Familie Peeters-Dubois',
    });
    expect((await change('Te laat')).status).toBe(409);
    expect(await lastActions(tenantId, 1)).toEqual([['family.updated', { fields: 'name' }]]);
  });

  it('can be archived, and then only read or reopened', async () => {
    const { admin, familyId } = await familyWith();
    const token = admin.accessToken;
    const path = `/families/${familyId}`;
    const setStatus = async (status: string) => {
      const { updatedAt } = (await api.call('GET', path, { token })).json<Family>();
      return api.call('PATCH', path, { token, body: { updatedAt, status } });
    };
    expect((await setStatus('archived')).status).toBe(200);
    expect((await api.call('GET', '/families', { token })).json<FamilyPage>().items).toEqual([]);
    const archived = await api.call('GET', '/families?status=archived', { token });
    expect(archived.json<FamilyPage>().items.map(({ id }) => id)).toEqual([familyId]);
    const add = () => api.call('POST', `${path}/recipients`, { token, body: oma });
    expect((await add()).status).toBe(409);
    expect((await invite(admin, familyId, 'sofie@voorbeeld.be')).status).toBe(409);
    expect((await setStatus('active')).status).toBe(200);
    expect((await add()).status).toBe(201);
  });
});

describe('access to a family', () => {
  async function statuses(token: string, familyId: string, memberId: string, recipientId: string) {
    const updatedAt = new Date(0).toISOString();
    const family = `/families/${familyId}`;
    const routes = [
      ['GET', family],
      ['GET', `${family}/members`],
      ['GET', `${family}/recipients`],
      ['GET', `/recipients/${recipientId}`],
      // The writes carry something that an allowed caller also gets refused, after the guard.
      ['PATCH', family, { updatedAt, name: 'Gekaapt' }],
      ['PATCH', `${family}/members/${randomUUID()}`, { role: 'reader' }],
      ['DELETE', `${family}/members/${memberId}`],
      ['GET', `${family}/invitations`],
      ['POST', `${family}/invitations`, { email: 'geen adres', role: 'reader' }],
      ['POST', `${family}/invitations/${randomUUID()}/resend`],
      ['DELETE', `${family}/invitations/${randomUUID()}`],
      ['POST', `${family}/recipients`, { displayName: '' }],
      ['PATCH', `/recipients/${recipientId}`, { updatedAt, displayName: 'Gekaapt' }],
      ['DELETE', `/recipients/${recipientId}`],
    ] as const;
    const answers = [];
    for (const [method, path, body] of routes) {
      answers.push((await api.call(method, path, { token, body })).status);
    }
    return answers;
  }

  it('is closed to the admin of another family, whatever the route', async () => {
    const [ours, theirs] = await Promise.all([familyWith(), familyWith()]);
    const { id } = await addRecipient(ours.admin, ours.familyId);
    const outsider = theirs.admin.accessToken;
    const answers = await statuses(outsider, ours.familyId, ours.memberId, id);
    expect(answers).toEqual(Array(14).fill(404));
    // Nor does an own family open the members of another.
    const path = `/families/${theirs.familyId}/members/${ours.memberId}`;
    expect((await api.call('DELETE', path, { token: outsider })).status).toBe(404);
  });

  it('is closed to the owner of the account who is not in the family', async () => {
    const { familyId, tenantId } = await familyWith();
    const owner = await api.register();
    await api.addMember(tenantId, owner.user.id, 'owner');
    const token = owner.accessToken;
    expect((await api.call('GET', `/families/${familyId}`, { token })).status).toBe(404);
  });

  it.each([
    ['family_admin', [200, 200, 200, 200, 409, 404, 204, 200, 400, 404, 404, 400, 409, 204]],
    ['editor', [200, 200, 200, 200, ...Array<number>(10).fill(403)]],
    ['contributor', [200, 200, ...Array<number>(12).fill(403)]],
    ['reader', [200, 200, ...Array<number>(12).fill(403)]],
  ])('gives %s exactly its own permissions', async (role, expected) => {
    const { admin, member, familyId } = await familyWith(role);
    const other = await api.register();
    const target = await api.addFamilyMember(familyId, other.user.id, 'reader');
    const { id } = await addRecipient(admin, familyId);
    expect(await statuses(member.accessToken, familyId, target, id)).toEqual(expected);
  });

  it('ends at once for a removed member, and answers 404 to a malformed id', async () => {
    const { admin, member, familyId, memberId } = await familyWith();
    const token = member.accessToken;
    expect((await api.call('GET', `/families/${familyId}`, { token })).status).toBe(200);
    const path = `/families/${familyId}/members/${memberId}`;
    expect((await api.call('DELETE', path, { token: admin.accessToken })).status).toBe(204);
    expect((await api.call('GET', `/families/${familyId}`, { token })).status).toBe(404);
    expect((await api.call('GET', '/families/peeters', { token })).status).toBe(404);
    expect((await api.call('GET', '/recipients/oma', { token })).status).toBe(404);
  });
});

describe('members', () => {
  it('get another role, and leave by themselves', async () => {
    const { admin, member, familyId, tenantId, memberId } = await familyWith();
    const path = `/families/${familyId}/members/${memberId}`;
    const changed = await api.call('PATCH', path, {
      token: admin.accessToken,
      body: { role: 'editor' },
    });
    expect(changed.json()).toMatchObject({ id: memberId, role: 'editor', displayName: 'Karim' });
    expect((await api.call('DELETE', path, { token: member.accessToken })).status).toBe(204);
    expect(await lastActions(tenantId, 2)).toEqual([
      ['family_member.role_changed', { from: 'contributor', to: 'editor' }],
      ['family_member.removed', { role: 'editor', by: 'self' }],
    ]);
  });

  it('always keep one admin, also when both leave together', async () => {
    const { admin, member, familyId, memberId, adminMemberId } = await familyWith('family_admin');
    const leave = (by: AuthResponse, id: string) =>
      api.call('DELETE', `/families/${familyId}/members/${id}`, { token: by.accessToken });
    const answers = await Promise.all([leave(admin, adminMemberId), leave(member, memberId)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
  });
});

describe('invitations', () => {
  it('travel by e-mail only, and let the invited person in once', async () => {
    const { admin, familyId, tenantId } = await familyWith();
    const guest = await api.register('Sofie');
    const { email } = guest.user;
    const created = await invite(admin, familyId, email.toUpperCase());
    expect(created.json()).toMatchObject({ email, role: 'contributor', emailSent: true });
    const token = api.lastInvitationToken(email);
    expect(token).not.toBe('');
    expect(created.text).not.toContain(token);

    const preview = await api.call('POST', '/family-invitations/preview', { body: { token } });
    expect(preview.json()).toEqual({
      familyName: 'Familie Peeters',
      inviterName: 'Lotte',
      email,
      role: 'contributor',
    });
    const accepted = await accept(guest, token);
    expect(accepted.json()).toMatchObject({ id: familyId, role: 'contributor' });
    expect((await accept(guest, token)).status).toBe(404);
    const user = await api.database.user.findUniqueOrThrow({ where: { id: guest.user.id } });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(await lastActions(tenantId, 2)).toEqual([
      ['invitation.created', { role: 'contributor' }],
      ['invitation.accepted', { role: 'contributor' }],
    ]);
    expect(api.logs.join('')).not.toContain(token);
  });

  it('are accepted once when clicked twice at the same time', async () => {
    const { admin, familyId } = await familyWith();
    const guest = await api.register();
    await invite(admin, familyId, guest.user.email);
    const token = api.lastInvitationToken(guest.user.email);
    const answers = await Promise.all([accept(guest, token), accept(guest, token)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 404]);
  });

  it('are worthless to someone else, after expiry, and when made up', async () => {
    const { admin, familyId } = await familyWith();
    const [guest, thief] = await Promise.all([api.register(), api.register()]);
    const { id } = (await invite(admin, familyId, guest.user.email)).json<SentFamilyInvitation>();
    const token = api.lastInvitationToken(guest.user.email);
    expect((await accept(thief, token)).status).toBe(404);
    expect((await accept(guest, randomUUID())).status).toBe(404);
    // The route for account invitations does not take it either.
    const body = { token };
    const wrongRoute = { token: guest.accessToken, body };
    expect((await api.call('POST', '/invitations/accept', wrongRoute)).status).toBe(404);
    const expiresAt = new Date(Date.now() - 1_000);
    await api.database.invitation.update({ where: { id }, data: { expiresAt } });
    expect((await accept(guest, token)).status).toBe(404);
    const preview = await api.call('POST', '/family-invitations/preview', { body });
    expect(preview.status).toBe(404);
  });

  it('stop working when revoked', async () => {
    const { admin, familyId, tenantId } = await familyWith();
    const guest = await api.register();
    const { id } = (await invite(admin, familyId, guest.user.email)).json<SentFamilyInvitation>();
    const path = `/families/${familyId}/invitations`;
    const token = admin.accessToken;
    const before = (await api.call('GET', path, { token })).json<FamilyInvitationPage>();
    expect(before.items.map((item) => item.id)).toEqual([id]);
    expect((await api.call('DELETE', `${path}/${id}`, { token })).status).toBe(204);
    expect((await api.call('DELETE', `${path}/${id}`, { token })).status).toBe(404);
    expect((await api.call('POST', `${path}/${id}/resend`, { token })).status).toBe(404);
    expect((await api.call('GET', path, { token })).json()).toMatchObject({ items: [] });
    expect((await accept(guest, api.lastInvitationToken(guest.user.email))).status).toBe(404);
    expect((await lastActions(tenantId, 1))[0]?.[0]).toBe('invitation.revoked');
    // The address is free for a new invitation.
    expect((await invite(admin, familyId, guest.user.email)).status).toBe(201);
  });

  it('can be sent again, which replaces the earlier link and revives an expired one', async () => {
    const { admin, familyId } = await familyWith();
    const guest = await api.register();
    const { email } = guest.user;
    const { id } = (await invite(admin, familyId, email)).json<SentFamilyInvitation>();
    const old = api.lastInvitationToken(email);
    expect((await invite(admin, familyId, email)).status).toBe(409);
    await api.database.invitation.update({ where: { id }, data: { expiresAt: new Date(0) } });
    const resend = () =>
      api.call('POST', `/families/${familyId}/invitations/${id}/resend`, {
        token: admin.accessToken,
      });
    expect((await resend()).json()).toMatchObject({ id, emailSent: true });
    expect((await accept(guest, old)).status).toBe(404);
    expect((await accept(guest, api.lastInvitationToken(email))).status).toBe(200);
    expect((await invite(admin, familyId, email)).status).toBe(409);
  });

  it('do not turn into a stream of mail to one address', async () => {
    const { admin, familyId } = await familyWith();
    const { id } = (
      await invite(admin, familyId, `${randomUUID()}@voorbeeld.be`)
    ).json<SentFamilyInvitation>();
    const answers = [];
    for (let i = 0; i < 6; i += 1) {
      const path = `/families/${familyId}/invitations/${id}/resend`;
      answers.push((await api.call('POST', path, { token: admin.accessToken })).status);
    }
    expect(answers).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('die with the role of the person who sent them', async () => {
    const { member: second, familyId, memberId } = await familyWith('family_admin');
    const guest = await api.register();
    await invite(second, familyId, guest.user.email);
    await api.database.familyMember.update({ where: { id: memberId }, data: { role: 'editor' } });
    expect((await accept(guest, api.lastInvitationToken(guest.user.email))).status).toBe(404);
  });

  it('bring back someone who left, in the new role', async () => {
    const { admin, member, familyId, memberId } = await familyWith('editor');
    const path = `/families/${familyId}/members/${memberId}`;
    await api.call('DELETE', path, { token: admin.accessToken });
    await invite(admin, familyId, member.user.email, 'reader');
    const back = await accept(member, api.lastInvitationToken(member.user.email));
    expect(back.json()).toMatchObject({ id: familyId, role: 'reader' });
  });

  it('stand when the mail server is down, and say so without naming anyone', async () => {
    const { admin, familyId } = await familyWith();
    const email = `${randomUUID()}@voorbeeld.be`;
    const send = vi.spyOn(api.mail, 'send').mockRejectedValueOnce(new Error(`550 <${email}>`));
    const created = await invite(admin, familyId, email);
    send.mockRestore();
    expect(created.status).toBe(201);
    expect(created.json()).toMatchObject({ emailSent: false });
    expect(api.logs.join('')).not.toContain(email);
  });
});

describe('recipients', () => {
  const list = async (by: AuthResponse, familyId: string, query = '') =>
    (
      await api.call('GET', `/families/${familyId}/recipients${query}`, { token: by.accessToken })
    ).json<RecipientPage>();

  it('can be several in one family, each with a language, a way of delivery and an address', async () => {
    const { admin, familyId, tenantId } = await familyWith();
    await addRecipient(admin, familyId);
    await addRecipient(admin, familyId, {
      displayName: 'Opa Marcel',
      locale: 'fr-BE',
      deliveryMode: 'both',
      address: { line1: 'Rue des Fleurs 8', postalCode: '4000', city: 'Liège' },
    });
    await addRecipient(admin, familyId, { displayName: 'Tante Rosa', deliveryMode: 'digital' });
    const { items } = await list(admin, familyId);
    expect(Object.fromEntries(items.map((item) => [item.displayName, item]))).toMatchObject({
      'Oma Jeanne': { locale: 'nl-BE', deliveryMode: 'print', postalName: 'Jeanne Peeters' },
      'Opa Marcel': { locale: 'fr-BE', deliveryMode: 'both', address: { city: 'Liège' } },
      'Tante Rosa': { locale: 'nl-BE', deliveryMode: 'digital', address: null },
    });
    const first = await list(admin, familyId, '?limit=2');
    const rest = await list(admin, familyId, `?limit=2&cursor=${first.nextCursor}`);
    expect([...first.items, ...rest.items]).toHaveLength(3);
    // The audit trail names no one.
    const trail = JSON.stringify(await lastActions(tenantId, 3));
    expect(trail).not.toMatch(/Jeanne|Lindestraat|Gent/);
  });

  it('change field by field, from the latest version only', async () => {
    const { admin, familyId, tenantId } = await familyWith();
    const { id, updatedAt } = await addRecipient(admin, familyId);
    const path = `/recipients/${id}`;
    const patch = (body: object) => api.call('PATCH', path, { token: admin.accessToken, body });
    // Paper without an address, whether the address goes or never was there.
    expect((await patch({ updatedAt, address: null })).status).toBe(400);
    const moved = { ...address, line1: 'Visserij 40' };
    const changed = await patch({ updatedAt, address: moved });
    expect(changed.json()).toMatchObject({
      displayName: 'Oma Jeanne',
      postalName: 'Jeanne Peeters',
      address: moved,
    });
    expect((await patch({ updatedAt, displayName: 'Te laat' })).status).toBe(409);
    expect(await lastActions(tenantId, 1)).toEqual([['recipient.updated', { fields: 'address' }]]);
  });

  it('keep their editions when archived, and can come back', async () => {
    const { admin, familyId, tenantId } = await familyWith();
    const { id } = await addRecipient(admin, familyId);
    const edition = await api.database.edition.create({
      data: {
        tenantId,
        familyId,
        recipientId: id,
        publicationType: 'gazette',
        periodStart: new Date('2026-12-01'),
        periodEnd: new Date('2026-12-31'),
        status: 'delivered',
        createdBy: admin.user.id,
        composedAt: new Date(),
        approvedAt: new Date(),
        approvedBy: admin.user.id,
        contentSnapshot: { title: 'De tulpen zijn er weer' },
        layoutSnapshot: { pages: [] },
      },
    });
    const token = admin.accessToken;
    const path = `/recipients/${id}`;
    expect((await api.call('DELETE', path, { token })).status).toBe(204);
    expect((await api.call('DELETE', path, { token })).status).toBe(204);
    expect((await list(admin, familyId)).items).toEqual([]);
    expect((await list(admin, familyId, '?status=archived')).items).toHaveLength(1);
    expect(await api.database.edition.findUnique({ where: { id: edition.id } })).toEqual(edition);
    // Nor can the row disappear behind the back of the API.
    await expect(api.database.recipient.delete({ where: { id } })).rejects.toThrow();
    expect(await lastActions(tenantId, 1)).toEqual([['recipient.archived', {}]]);

    const { updatedAt } = (await api.call('GET', path, { token })).json<Recipient>();
    const body = { updatedAt, status: 'active' };
    expect((await api.call('PATCH', path, { token, body })).json()).toMatchObject({
      status: 'active',
    });
  });
});
