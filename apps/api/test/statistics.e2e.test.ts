import { randomUUID } from 'node:crypto';
import { type AuthResponse, statisticsSchema } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StatisticsReportService } from '../src/statistics/statistics-report.service.js';
import { TestApi } from './support.js';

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
  await api.database.visitEvent.deleteMany({ where: { visitorId: { in: visitors } } });
  await api.database.tenant.delete({ where: { id: platformId } });
  await api.close();
});

const visitors: string[] = [];
const newVisitor = () => {
  const id = randomUUID();
  visitors.push(id);
  return id;
};
const send = (visitorId: string, ...events: object[]) =>
  api.call('POST', '/statistics/events', { body: { visitorId, events } });
const read = async (query = '') => {
  const answer = await api.call('GET', `/admin/statistics${query}`, { token: admin.accessToken });
  expect(answer.status, answer.text).toBe(200);
  return statisticsSchema.parse(answer.json());
};

/** Months long ago in which nothing else happened, so the numbers are exact. */
const inMonth = (month: string, day = 10) =>
  new Date(`${month}-${String(day).padStart(2, '0')}T12:00:00Z`);

describe('what a visitor sends', () => {
  it('is kept without who it was', async () => {
    const visitorId = newVisitor();
    const sent = await send(
      visitorId,
      { kind: 'page', page: 'start', source: 'search', loadMs: 812 },
      { kind: 'account', page: 'sign-up' },
    );
    expect(sent.status).toBe(204);
    const rows = await api.database.visitEvent.findMany({
      where: { visitorId },
      orderBy: { id: 'asc' },
    });
    expect(rows).toMatchObject([
      { kind: 'page', page: 'start', source: 'search', loadMs: 812 },
      { kind: 'account', page: 'sign-up', source: null, loadMs: null },
    ]);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
      ['createdAt', 'id', 'kind', 'loadMs', 'page', 'source', 'visitorId'].sort(),
    );
  });

  it('is refused when it says more than it should', async () => {
    const visitorId = newVisitor();
    for (const event of [
      { kind: 'page', page: `/families/${randomUUID()}` },
      { kind: 'error', page: 'start', message: 'Dag oma' },
    ]) {
      expect((await send(visitorId, event)).status).toBe(400);
    }
    expect(await api.database.visitEvent.count({ where: { visitorId } })).toBe(0);
  });

  it('goes away when somebody changes their mind, and nobody else loses anything', async () => {
    const [leaving, staying] = [newVisitor(), newVisitor()];
    await send(leaving, { kind: 'page', page: 'start' });
    await send(staying, { kind: 'page', page: 'start' });
    const forget = await api.call('POST', '/statistics/forget', { body: { visitorId: leaving } });
    expect(forget.status).toBe(204);
    expect(await api.database.visitEvent.count({ where: { visitorId: leaving } })).toBe(0);
    expect(await api.database.visitEvent.count({ where: { visitorId: staying } })).toBe(1);
  });

  it('counts a yes and a no, and nothing else about it', async () => {
    const before = (await read()).consent;
    for (const answer of ['yes', 'no', 'no']) {
      const said = await api.call('POST', '/statistics/consent', { body: { answer } });
      expect(said.status).toBe(204);
    }
    const after = (await read()).consent;
    expect(after.yes).toBeGreaterThanOrEqual(before.yes + 1);
    expect(after.no).toBeGreaterThanOrEqual(before.no + 2);
  });
});

describe('the numbers', () => {
  it('do not exist for anybody but who runs the platform', async () => {
    const { accessToken } = await api.register();
    for (const token of [accessToken, printer.accessToken]) {
      expect((await api.call('GET', '/admin/statistics', { token })).status).toBe(404);
    }
    expect((await api.call('GET', '/admin/statistics')).status).toBe(401);
    const both = await api.call('GET', '/admin/statistics?weeks=4&month=2027-01', {
      token: admin.accessToken,
    });
    expect(both.status).toBe(400);
  });

  it('count visitors once, by how they came in first', async () => {
    const [first, second] = [newVisitor(), newVisitor()];
    const at = (visitorId: string, day: number, event: object) => ({
      visitorId,
      kind: 'page',
      page: 'start',
      createdAt: inMonth('2021-03', day),
      ...event,
    });
    await api.database.visitEvent.createMany({
      data: [
        at(first, 2, { source: 'invitation', loadMs: 400 }),
        at(first, 20, { source: 'direct', loadMs: 800 }),
        at(first, 20, { page: 'sign-up', loadMs: 500 }),
        at(first, 20, { page: 'sign-up', kind: 'account' }),
        at(second, 31, { source: 'search', loadMs: 1_200 }),
        at(second, 31, { kind: 'error' }),
        { ...at(second, 1, {}), createdAt: new Date('2021-02-28T22:30:00Z') },
        // Already April in Belgium.
        { ...at(newVisitor(), 1, {}), createdAt: new Date('2021-03-31T22:30:00Z') },
      ],
    });
    const march = await read('?month=2021-03');
    expect(march).toMatchObject({
      from: '2021-03-01',
      to: '2021-03-31',
      totals: { visitors: 2 },
      previous: { visitors: 1 },
      sources: { invitation: 1, search: 1, direct: 0 },
      visits: { visitors: 2, sawSignUp: 1, madeAccount: 1 },
      pages: [
        { page: 'start', views: 3, loadMs: 1_000, errors: 1 },
        { page: 'sign-up', views: 1, loadMs: 500, errors: 0 },
      ],
    });
    expect(march.weeks).toEqual([
      { from: '2021-03-01', visitors: 1 },
      { from: '2021-03-04', visitors: 0 },
      { from: '2021-03-11', visitors: 0 },
      { from: '2021-03-18', visitors: 1 },
      { from: '2021-03-25', visitors: 1 },
    ]);
  });

  it('tell how far accounts come, and what families do', async () => {
    const createdAt = inMonth('2021-06');
    const people = [await api.register('A'), await api.register('B'), await api.register('C')];
    const ids = people.map(({ user }) => user.id);
    await api.database.user.updateMany({ where: { id: { in: ids } }, data: { createdAt } });
    const [a, b] = people as [AuthResponse, AuthResponse, AuthResponse];
    const family = await api.createFamily(a.accessToken, null);
    await api.addFamilyMember(family.id, b.user.id, 'reader');
    const scope = { familyId: family.id, tenantId: family.tenantId };
    await api.database.message.create({
      data: {
        ...scope,
        authorId: a.user.id,
        body: 'Een geheim bericht.',
        status: 'submitted',
        submittedAt: createdAt,
      },
    });
    const recipient = await api.database.recipient.create({
      data: { ...scope, displayName: 'Oma' },
    });
    await api.database.edition.create({
      data: {
        ...scope,
        recipientId: recipient.id,
        publicationType: 'gazette',
        periodStart: new Date('2021-05-01'),
        periodEnd: new Date('2021-05-31'),
        createdBy: a.user.id,
        contentSnapshot: {},
        layoutSnapshot: {},
        composedAt: createdAt,
        status: 'rendered',
        approvedAt: createdAt,
        approvedBy: a.user.id,
      },
    });
    const answer = await api.call('GET', '/admin/statistics?month=2021-06', {
      token: admin.accessToken,
    });
    const june = statisticsSchema.parse(answer.json());
    expect(june.accounts).toEqual({ made: 3, inFamily: 2, wroteMessage: 1, gotGazette: 1 });
    expect(june.totals).toMatchObject({
      newAccounts: 3,
      activeFamilies: 1,
      messages: 1,
      gazettes: 1,
    });
    expect(answer.text).not.toContain('geheim');
    await api.database.user.updateMany({
      where: { id: { in: ids } },
      data: { createdAt: new Date() },
    });
    await api.database.tenant.update({ where: { id: family.tenantId }, data: { name: 'Weg' } });
    await api.database.edition.deleteMany({ where: { familyId: family.id } });
    await api.database.message.deleteMany({ where: { familyId: family.id } });
  });

  it('follow the money', async () => {
    const payer = await api.register();
    const family = await api.createFamily(payer.accessToken, null);
    const subscription = await api.subscribe(family, 'ruim');
    const paidAt = inMonth('2021-09');
    await api.database.subscription.update({
      where: { id: subscription.id },
      data: { createdAt: paidAt },
    });
    const pay = (data: object) =>
      api.database.payment.create({
        data: {
          familyId: family.id,
          tenantId: family.tenantId,
          payerUserId: payer.user.id,
          subscriptionId: subscription.id,
          provider: 'mock',
          idempotencyKey: randomUUID(),
          purpose: 'renewal',
          planCode: 'ruim',
          planName: 'Ruim',
          billingInterval: 'month',
          months: 1,
          amountMinor: 1_495,
          vatCountry: 'BE',
          vatRateBasisPoints: 2_100,
          vatMinor: 259,
          status: 'paid',
          paidAt,
          ...data,
        },
      });
    const made = [
      await pay({ receiptNumber: randomUUID() }),
      await pay({ receiptNumber: randomUUID() }),
      await pay({
        status: 'refunded',
        refundedAt: inMonth('2021-09', 20),
        receiptNumber: randomUUID(),
      }),
      await pay({ status: 'failed', paidAt: null, updatedAt: paidAt }),
    ];
    await api.database.auditLog.createMany({
      data: [1, 2].map(() => ({
        action: 'subscription.cancelled',
        resourceType: 'family',
        resourceId: family.id,
        createdAt: paidAt,
      })),
    });
    const { totals, currency } = await read('?month=2021-09');
    expect(currency).toBe('EUR');
    expect(totals).toMatchObject({
      newSubscriptions: 1,
      cancellations: 1,
      failedPayments: 1,
      receivedMinor: 2_990,
      gifts: 0,
    });
    await api.database.payment.deleteMany({ where: { id: { in: made.map(({ id }) => id) } } });
    await api.database.subscription.delete({ where: { id: subscription.id } });
    await api.database.auditLog.deleteMany({ where: { resourceId: family.id, createdAt: paidAt } });
  });

  it('count what our own server could not answer', async () => {
    const before = (await read()).serverErrors;
    const broken = vi
      .spyOn(StatisticsReportService.prototype, 'get')
      .mockRejectedValueOnce(new Error('kapot'));
    const answer = await api.call('GET', '/admin/statistics', { token: admin.accessToken });
    broken.mockRestore();
    expect(answer.status).toBe(500);
    await vi.waitFor(async () => expect((await read()).serverErrors).toBeGreaterThan(before));
  });
});
