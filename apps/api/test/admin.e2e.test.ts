import { randomUUID } from 'node:crypto';
import {
  adminAccountPageSchema,
  adminEditionPageSchema,
  adminFamilyPageSchema,
  adminOverviewSchema,
  adminPersonPageSchema,
  adminSubscriptionPageSchema,
  auditLogPageSchema,
  type AuthResponse,
  supportAccessPageSchema,
  supportAccessSchema,
  supportFamilySchema,
  supportVisitPageSchema,
} from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { metricsToken, password, TestApi } from './support.js';

let api: TestApi;
let admin: AuthResponse;
let printer: AuthResponse;
let platformId: string;
beforeAll(async () => {
  api = await TestApi.start();
  [admin, printer] = [await api.register('Wout'), await api.register('Nora')];
  const platform = await api.database.tenant.create({
    data: { name: 'Family Gazette', slug: `beheer-${randomUUID()}`, tenantType: 'platform' },
  });
  platformId = platform.id;
  await api.addMember(platformId, admin.user.id, 'admin');
  await api.addMember(platformId, printer.user.id, 'editor');
});
afterAll(async () => {
  await api.database.auditLog.deleteMany({ where: { tenantId: platformId } });
  await api.database.tenant.delete({ where: { id: platformId } });
  await api.close();
});

const get = (path: string, token = admin.accessToken) => api.call('GET', path, { token });
const reason = 'De krant van oma kwam niet aan, we kijken het adres na.';
const start = (familyId: string, token = admin.accessToken, body: object = {}) =>
  api.call('POST', '/admin/support-access', {
    token,
    body: { familyId, reason, minutes: 30, ...body },
  });

/** A family with an address, a secret message, a chat and a gazette. */
async function createBusyFamily() {
  const owner = await api.register('Lotte');
  const family = await api.createFamily(owner.accessToken);
  const scope = { familyId: family.id, tenantId: family.tenantId };
  const recipient = await api.database.recipient.create({
    data: {
      ...scope,
      displayName: 'Oma Jeanne',
      addressLine1: 'Lindestraat 12',
      postalCode: '9000',
      city: 'Gent',
    },
  });
  await api.database.message.create({
    data: { ...scope, authorId: owner.user.id, body: 'Dit is ons geheim.' },
  });
  const edition = await api.database.edition.create({
    data: {
      ...scope,
      recipientId: recipient.id,
      publicationType: 'gazette',
      periodStart: new Date('2026-12-01'),
      periodEnd: new Date('2026-12-31'),
      title: 'Het geheim van oma',
      createdBy: owner.user.id,
    },
  });
  return { owner, family, recipient, edition };
}

describe('the admin pages', () => {
  const pages = [
    '/admin/overview',
    '/admin/users',
    '/admin/tenants',
    '/admin/families',
    '/admin/editions',
    '/admin/subscriptions',
    '/admin/audit-logs',
    '/admin/support-access',
  ];

  it.each(pages)('%s does not exist for anybody else', async (path) => {
    const outsider = await api.register();
    await api.createFamily(outsider.accessToken);
    expect((await api.call('GET', path)).status).toBe(401);
    expect((await get(path, outsider.accessToken)).status).toBe(404);
    // The printing house sees orders, and nothing about people.
    expect((await get(path, printer.accessToken)).status).toBe(404);
    expect((await get(path)).status).toBe(200);
  });

  it('keeps the orders open for both', async () => {
    expect((await get('/admin/print-orders', printer.accessToken)).status).toBe(200);
    expect((await get('/admin/print-orders')).status).toBe(200);
  });

  it('counts, and says what needs attention', async () => {
    const before = adminOverviewSchema.parse((await get('/admin/overview')).json());
    const { family, owner } = await createBusyFamily();
    await api.database.payment.create({
      data: {
        familyId: family.id,
        tenantId: family.tenantId,
        payerUserId: owner.user.id,
        provider: 'mock',
        amountMinor: 495,
        status: 'pending',
        idempotencyKey: randomUUID(),
        purpose: 'start',
        planCode: 'ruim',
        planName: 'Ruim',
        billingInterval: 'month',
        months: 1,
        vatCountry: 'BE',
        vatRateBasisPoints: 2100,
        vatMinor: 86,
        createdAt: new Date(Date.now() - 2 * 86_400_000),
      },
    });
    const after = adminOverviewSchema.parse((await get('/admin/overview')).json());
    expect(after.counts.families).toBeGreaterThan(before.counts.families);
    expect(after.counts.people).toBeGreaterThan(before.counts.people);
    expect(after.attention.openPayments).toBeGreaterThan(before.attention.openPayments);
    expect(after.queues?.map(({ name }) => name)).toContain('data-requests');
  });

  it('finds a person by the whole address only, and hides the address', async () => {
    const { user } = await api.register('Marie-Jeanne Zeldzaam');
    const find = async (q: string) =>
      adminPersonPageSchema.parse((await get(`/admin/users?q=${encodeURIComponent(q)}`)).json());
    const [found] = (await find(user.email)).items;
    expect(found).toMatchObject({ id: user.id, displayName: 'Marie-Jeanne Zeldzaam' });
    expect(found?.email).toBe(`${user.email[0]}•••@voorbeeld.be`);
    expect((await find(user.id)).items).toHaveLength(1);
    expect((await find(user.email.slice(0, 12) + '@')).items).toEqual([]);
    expect((await find('zeldzaam')).items.length).toBeGreaterThan(0);
  });

  it('finds who asked to delete the account, and nobody else', async () => {
    const [leaving, staying] = [await api.register('Lena Weg'), await api.register('Bram Blijft')];
    const find = async (id: string) =>
      adminPersonPageSchema.parse((await get(`/admin/users?status=leaving&q=${id}`)).json()).items;
    await api.call('POST', '/me/data-requests', {
      token: leaving.accessToken,
      body: { kind: 'deletion', password },
    });
    expect(await find(leaving.user.id)).toMatchObject([
      { displayName: 'Lena Weg', deletionScheduledFor: expect.any(String) as string },
    ]);
    expect(await find(staying.user.id)).toEqual([]);
  });

  it('lists accounts, families, editions and subscriptions without what a family wrote', async () => {
    const { family, edition } = await createBusyFamily();
    const q = `?q=${family.id}`;
    const answers = [
      await get(`/admin/tenants?q=${family.tenantId}`),
      await get(`/admin/families${q}`),
      await get(`/admin/editions${q}`),
      await get(`/admin/subscriptions${q}`),
    ] as const;
    const [accounts, families, editions, subscriptions] = answers;
    expect(adminAccountPageSchema.parse(accounts.json()).items).toMatchObject([
      { id: family.tenantId, type: 'consumer', members: 1, families: 1 },
    ]);
    expect(adminFamilyPageSchema.parse(families.json()).items).toMatchObject([
      { id: family.id, members: 1, recipients: 1, planCode: 'ruim' },
    ]);
    expect(adminEditionPageSchema.parse(editions.json()).items).toMatchObject([
      { id: edition.id, periodStart: '2026-12-01', status: 'draft' },
    ]);
    expect(adminSubscriptionPageSchema.parse(subscriptions.json()).items).toMatchObject([
      { familyId: family.id, planCode: 'ruim', status: 'active' },
    ]);
    for (const { text } of answers) expect(text).not.toMatch(/geheim|Lindestraat/);
  });

  it('pages from new to old without a gap', async () => {
    const people = [await api.register(), await api.register(), await api.register()];
    const ids: string[] = [];
    let cursor: string | null = null;
    // Other test files register people meanwhile, so the three are somewhere among the newest.
    for (let page = 0; page < 200 && !people.every(({ user }) => ids.includes(user.id)); page++) {
      const path: string = `/admin/users?limit=2${cursor ? `&cursor=${cursor}` : ''}`;
      const answer = adminPersonPageSchema.parse((await get(path)).json());
      ids.push(...answer.items.map(({ id }) => id));
      cursor = answer.nextCursor;
      if (!cursor) break;
    }
    const order = people.map(({ user }) => ids.indexOf(user.id));
    expect(order.every((place) => place >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => b - a));
    expect(new Set(ids).size).toBe(ids.length);
    expect((await get(`/admin/users?cursor=${randomUUID()}`)).status).toBe(400);
  });

  it('reads the log, by action and by account', async () => {
    const { family } = await createBusyFamily();
    const path = `/admin/audit-logs?tenantId=${family.tenantId}`;
    const all = auditLogPageSchema.parse((await get(path)).json());
    expect(all.items.length).toBeGreaterThan(0);
    const some = auditLogPageSchema.parse((await get(`${path}&action=tenant.created`)).json());
    expect(some.items).toMatchObject([{ action: 'tenant.created', actorName: 'Lotte' }]);
    const first = auditLogPageSchema.parse((await get(`${path}&limit=1`)).json());
    if (all.items.length > 1) {
      const next = await get(`${path}&limit=1&cursor=${first.nextCursor}`);
      expect(auditLogPageSchema.parse(next.json()).items[0]?.id).toBe(all.items[1]?.id);
    }
    expect((await get('/admin/audit-logs?action=Robert%27--')).status).toBe(400);
  });
});

describe('support access', () => {
  it('needs a family, a reason and an end', async () => {
    const { family } = await createBusyFamily();
    expect((await start(family.id, admin.accessToken, { reason: 'Zomaar' })).status).toBe(400);
    expect((await start(family.id, admin.accessToken, { minutes: 600 })).status).toBe(400);
    expect((await start(randomUUID())).status).toBe(404);
    expect((await start(family.id, printer.accessToken)).status).toBe(404);
    expect((await start(family.id, (await api.register()).accessToken)).status).toBe(404);
  });

  it('opens one family for a while, and tells that family', async () => {
    const { family, owner } = await createBusyFamily();
    const response = await start(family.id);
    expect(response.status).toBe(201);
    const access = supportAccessSchema.parse(response.json());
    expect(access).toMatchObject({ familyId: family.id, reason, active: true, mine: true });
    expect(Date.parse(access.endsAt) - Date.parse(access.startedAt)).toBe(30 * 60_000);
    expect((await start(family.id)).status).toBe(409);

    const mail = api.mail.sent.findLast(({ to }) => to === owner.user.email);
    expect(mail?.text).toContain(reason);
    const visits = await get(`/families/${family.id}/support-access`, owner.accessToken);
    expect(supportVisitPageSchema.parse(visits.json()).items).toMatchObject([
      { operatorName: 'Wout', reason, active: true },
    ]);

    const answer = await get(`/admin/support-access/${access.id}/family`);
    const seen = supportFamilySchema.parse(answer.json());
    expect(seen.members).toMatchObject([{ displayName: 'Lotte', email: owner.user.email }]);
    expect(seen.recipients[0]?.address).toMatchObject({ line1: 'Lindestraat 12', city: 'Gent' });
    expect(seen.editions).toHaveLength(1);
    expect(seen.subscription?.planCode).toBe('ruim');
    expect(answer.text).not.toContain('geheim');

    const log = await api.database.auditLog.findMany({
      where: { tenantId: family.tenantId, resourceId: access.id },
      orderBy: { id: 'asc' },
    });
    expect(log.map(({ action }) => action)).toEqual(['support.started', 'support.viewed']);
    expect(JSON.stringify(log.map(({ metadata }) => metadata))).not.toContain('krant');
  });

  it('gives no way into the family itself', async () => {
    const { family } = await createBusyFamily();
    await start(family.id);
    for (const path of ['', '/messages', '/recipients', '/chat-rooms', '/support-access']) {
      expect((await get(`/families/${family.id}${path}`)).status).toBe(404);
    }
  });

  it('is for who asked, and stops at the end', async () => {
    const { family } = await createBusyFamily();
    const { id } = supportAccessSchema.parse((await start(family.id)).json());
    const colleague = await api.register('Ines');
    await api.addMember(platformId, colleague.user.id, 'owner');
    const path = `/admin/support-access/${id}`;
    expect((await get(`${path}/family`, colleague.accessToken)).status).toBe(404);
    const list = supportAccessPageSchema.parse(
      (await get('/admin/support-access', colleague.accessToken)).json(),
    );
    expect(list.items.find((item) => item.id === id)).toMatchObject({ mine: false, active: true });

    // A colleague can close a door that was left open.
    const end = () => api.call('POST', `${path}/end`, { token: colleague.accessToken });
    expect((await end()).json()).toMatchObject({ active: false });
    expect((await end()).status).toBe(200);
    expect((await get(`${path}/family`)).status).toBe(403);
    expect((await start(family.id)).status).toBe(201);
  });

  it('ends by itself', async () => {
    const { family } = await createBusyFamily();
    const past = new Date(Date.now() - 3_600_000);
    const { id } = await api.database.supportAccess.create({
      data: {
        tenantId: family.tenantId,
        familyId: family.id,
        operatorId: admin.user.id,
        reason,
        createdAt: past,
        expiresAt: new Date(past.getTime() + 1_800_000),
      },
    });
    expect((await get(`/admin/support-access/${id}/family`)).status).toBe(403);
    // Nobody can stretch it, not even with a mistake in the code.
    await expect(
      api.database.supportAccess.update({
        where: { id },
        data: { expiresAt: new Date(Date.now() + 3_600_000) },
      }),
    ).rejects.toThrow();
  });

  it('shows the visits to this family only', async () => {
    const [one, other] = [await createBusyFamily(), await createBusyFamily()];
    await start(one.family.id);
    const path = `/families/${one.family.id}/support-access`;
    expect((await get(path, other.owner.accessToken)).status).toBe(404);
    const own = await get(`/families/${other.family.id}/support-access`, other.owner.accessToken);
    expect(supportVisitPageSchema.parse(own.json()).items).toEqual([]);
  });
});

describe('metrics', () => {
  it('needs the token, and names routes instead of ids', async () => {
    const { family, owner } = await createBusyFamily();
    await get(`/families/${family.id}`, owner.accessToken);
    expect((await api.call('GET', '/metrics')).status).toBe(404);
    expect((await get('/metrics')).status).toBe(404);
    const answer = await get('/metrics', metricsToken);
    expect(answer.status).toBe(200);
    expect(answer.text).toMatch(/http_request_duration_seconds_count\{.*route="[^"]*:familyId"/);
    expect(answer.text).not.toContain(family.id);
  });
});
