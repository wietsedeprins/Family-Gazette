import { randomUUID } from 'node:crypto';
import type { AuthResponse, Invitation } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

/** An account with an owner, and one more member in the given role. */
async function accountWith(role: string, type = 'care_organization') {
  const [owner, member] = await Promise.all([api.register('Eigenaar'), api.register('Lid')]);
  const tenantId = await api.createTenant(owner.accessToken, type);
  const memberId = await api.addMember(tenantId, member.user.id, role);
  const rows = await api.database.tenantMembership.findMany({ where: { tenantId } });
  const ownerMemberId = rows.find(({ userId }) => userId === owner.user.id)?.id ?? '';
  return { owner, member, tenantId, memberId, ownerMemberId };
}

const actions = async (tenantId: string) =>
  (await api.database.auditLog.findMany({ where: { tenantId }, orderBy: { id: 'asc' } })).map(
    ({ action, metadata }) => [action, metadata],
  );

describe('accounts', () => {
  it.each(['consumer', 'care_organization'])('creates a %s account', async (type) => {
    const { accessToken: token } = await api.register();
    const body = { name: 'Familie Peeters', type };
    const created = await api.call('POST', '/tenants', { token, body });
    expect(created.status).toBe(201);
    expect(created.json()).toMatchObject({ ...body, role: 'owner', defaultLocale: 'nl-BE' });
    const { id } = created.json<{ id: string }>();
    expect((await api.call('GET', `/tenants/${id}`, { token })).json()).toEqual(created.json());
    // A family account comes with its first family, a care account with its organization.
    expect(await actions(id)).toEqual([
      ['tenant.created', { type }],
      [type === 'consumer' ? 'family.created' : 'organization.created', {}],
    ]);
  });

  it('never creates a platform account', async () => {
    const { accessToken: token } = await api.register();
    const body = { name: 'Platform', type: 'platform' };
    expect((await api.call('POST', '/tenants', { token, body })).status).toBe(400);
  });

  it('lists only the accounts of the caller, page by page', async () => {
    const [lotte, stranger] = await Promise.all([api.register(), api.register()]);
    await api.createTenant(stranger.accessToken);
    const mine = [];
    for (let i = 0; i < 3; i += 1) mine.push(await api.createTenant(lotte.accessToken));

    const token = lotte.accessToken;
    type Page = { items: { id: string }[]; nextCursor: string | null };
    const first = (await api.call('GET', '/tenants?limit=2', { token })).json<Page>();
    const cursor = first.nextCursor ?? '';
    const rest = (
      await api.call('GET', `/tenants?limit=2&cursor=${cursor}`, { token })
    ).json<Page>();
    expect(rest.nextCursor).toBeNull();
    const seen = [...first.items, ...rest.items].map(({ id }) => id);
    expect(seen.sort()).toEqual(mine.sort());
  });
});

describe('access', () => {
  const routes = (tenantId: string, memberId: string) =>
    [
      ['GET', `/tenants/${tenantId}`, undefined],
      ['GET', `/tenants/${tenantId}/members`, undefined],
      ['PATCH', `/tenants/${tenantId}/members/${memberId}`, { role: 'viewer' }],
      ['POST', `/tenants/${tenantId}/invitations`, { email: 'a@voorbeeld.be', role: 'viewer' }],
    ] as const;

  const statuses = (token: string, tenantId: string, memberId: string) =>
    Promise.all(
      routes(tenantId, memberId).map(async ([method, path, body]) => {
        return (await api.call(method, path, { token, body })).status;
      }),
    );

  it('hides an account from the owner of another one', async () => {
    const [ours, theirs] = await Promise.all([accountWith('editor'), accountWith('editor')]);
    const outsider = theirs.owner.accessToken;
    expect(await statuses(outsider, ours.tenantId, ours.memberId)).toEqual([404, 404, 404, 404]);
    // Nor does an own account open the members of another.
    const path = `/tenants/${theirs.tenantId}/members/${ours.memberId}`;
    const body = { role: 'viewer' };
    expect((await api.call('PATCH', path, { token: outsider, body })).status).toBe(404);
  });

  it.each([
    ['admin', [200, 200, 200, 201]],
    ['editor', [200, 200, 403, 403]],
    ['member', [200, 200, 403, 403]],
    ['viewer', [200, 403, 403, 403]],
    ['care_staff', [200, 403, 403, 403]],
  ])('gives %s exactly its own permissions', async (role, expected) => {
    const { tenantId, member } = await accountWith(role);
    const other = await api.register();
    const target = await api.addMember(tenantId, other.user.id, 'member');
    expect(await statuses(member.accessToken, tenantId, target)).toEqual(expected);
  });

  it('closes at once for a revoked member and a suspended account', async () => {
    const { tenantId, memberId, owner, member } = await accountWith('editor');
    const revoke = { where: { id: memberId }, data: { status: 'revoked' } };
    await api.database.tenantMembership.update(revoke);
    const open = async ({ accessToken: token }: AuthResponse) =>
      (await api.call('GET', `/tenants/${tenantId}`, { token })).status;
    expect(await open(member)).toBe(404);
    expect(await open(owner)).toBe(200);
    await api.database.tenant.update({ where: { id: tenantId }, data: { status: 'suspended' } });
    expect(await open(owner)).toBe(404);
  });

  it('answers 404 to an id that is not a uuid', async () => {
    const { accessToken: token } = await api.register();
    expect((await api.call('GET', '/tenants/demo-familie', { token })).status).toBe(404);
  });
});

describe('roles', () => {
  const change = (token: string, tenantId: string, memberId: string, role: string) =>
    api.call('PATCH', `/tenants/${tenantId}/members/${memberId}`, { token, body: { role } });

  it('records who changed which role', async () => {
    const { owner, tenantId, memberId } = await accountWith('member');
    const response = await change(owner.accessToken, tenantId, memberId, 'editor');
    expect(response.json()).toMatchObject({ id: memberId, role: 'editor', displayName: 'Lid' });
    expect((await actions(tenantId)).at(-1)).toEqual([
      'membership.role_changed',
      { from: 'member', to: 'editor' },
    ]);
  });

  it('keeps an admin from promoting anyone, or touching the owner', async () => {
    const { member: admin, tenantId, memberId, ownerMemberId } = await accountWith('admin');
    const token = admin.accessToken;
    expect((await change(token, tenantId, memberId, 'owner')).status).toBe(403);
    expect((await change(token, tenantId, ownerMemberId, 'viewer')).status).toBe(403);
  });

  it('always keeps one owner, also when both step down together', async () => {
    const { owner, member, tenantId, memberId, ownerMemberId } = await accountWith('owner');
    const answers = await Promise.all([
      change(owner.accessToken, tenantId, ownerMemberId, 'editor'),
      change(member.accessToken, tenantId, memberId, 'editor'),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it('has no care staff in a family account', async () => {
    const { owner, tenantId, memberId } = await accountWith('member', 'consumer');
    const response = await change(owner.accessToken, tenantId, memberId, 'care_staff');
    expect(response.status).toBe(400);
  });
});

describe('invitations', () => {
  async function invite(from: AuthResponse, tenantId: string, email: string, role = 'editor') {
    const path = `/tenants/${tenantId}/invitations`;
    return api.call('POST', path, { token: from.accessToken, body: { email, role } });
  }
  const accept = (user: AuthResponse, token: string) =>
    api.call('POST', '/invitations/accept', { token: user.accessToken, body: { token } });

  it('brings in the invited person, once', async () => {
    const { owner, tenantId } = await accountWith('member');
    const guest = await api.register('Nicht');
    const created = await invite(owner, tenantId, guest.user.email.toUpperCase());
    const { id, token } = created.json<Invitation>();
    const row = await api.database.invitation.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(row)).not.toContain(token);

    const accepted = await accept(guest, token);
    expect(accepted.json()).toMatchObject({ id: tenantId, role: 'editor' });
    expect((await accept(guest, token)).status).toBe(404);
    expect((await actions(tenantId)).slice(-2)).toEqual([
      ['invitation.created', { role: 'editor' }],
      ['invitation.accepted', { role: 'editor' }],
    ]);
  });

  it('is worthless to someone else, after expiry, and when made up', async () => {
    const { owner, tenantId } = await accountWith('member');
    const [guest, thief] = await Promise.all([api.register(), api.register()]);
    const { id, token } = (await invite(owner, tenantId, guest.user.email)).json<Invitation>();
    expect((await accept(thief, token)).status).toBe(404);
    expect((await accept(guest, randomUUID())).status).toBe(404);
    const expiresAt = new Date(Date.now() - 1_000);
    await api.database.invitation.update({ where: { id }, data: { expiresAt } });
    expect((await accept(guest, token)).status).toBe(404);
  });

  it('cannot grant more than the inviter may, now or later', async () => {
    const { member: admin, tenantId, memberId } = await accountWith('admin');
    const guest = await api.register();
    expect((await invite(admin, tenantId, guest.user.email, 'admin')).status).toBe(403);
    const { token } = (await invite(admin, tenantId, guest.user.email)).json<Invitation>();
    await api.database.tenantMembership.update({
      where: { id: memberId },
      data: { role: 'viewer' },
    });
    expect((await accept(guest, token)).status).toBe(404);
  });
});
