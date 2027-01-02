import { randomUUID } from 'node:crypto';
import { type AuthResponse, dataOverviewSchema, dataRequestSchema } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { password, TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const overview = async ({ accessToken: token }: AuthResponse) =>
  dataOverviewSchema.parse((await api.call('GET', '/me/data', { token })).json());
const ask = ({ accessToken: token }: AuthResponse, body: object) =>
  api.call('POST', '/me/data-requests', { token, body });
const askDeletion = (person: AuthResponse) => ask(person, { kind: 'deletion', password });

describe('a copy of your data', () => {
  it('is made once, and told about', async () => {
    const person = await api.register();
    const first = await ask(person, { kind: 'export' });
    expect(first.status).toBe(201);
    const request = dataRequestSchema.parse(first.json());
    expect(request).toMatchObject({ kind: 'export', status: 'queued' });
    expect(dataRequestSchema.parse((await ask(person, { kind: 'export' })).json()).id).toBe(
      request.id,
    );
    expect((await overview(person)).export?.id).toBe(request.id);
    expect(await api.queuedExport(request.id)).toBe(true);
  });

  it('is for its owner only, and only for a while', async () => {
    const [person, stranger] = [await api.register(), await api.register()];
    const make = (expiresAt: Date) =>
      api.database.dataRequest.create({
        data: {
          userId: person.user.id,
          kind: 'export',
          status: 'ready',
          storageKey: `data-exports/${randomUUID()}/1/family-gazette.zip`,
          fileSizeBytes: 10,
          expiresAt,
        },
      });
    const file = (id: string, { accessToken: token }: AuthResponse) =>
      api.call('GET', `/me/data-requests/${id}/file`, { token });
    const { id } = await make(new Date(Date.now() + 60_000));
    expect((await api.call('GET', `/me/data-requests/${id}/file`)).status).toBe(401);
    expect((await file(id, stranger)).status).toBe(404);
    const answer = await file(id, person);
    expect(answer.json()).toEqual({ url: expect.stringContaining('family-gazette.zip') });
    expect(api.logs.join('')).not.toContain('X-Amz-Signature');

    const old = await make(new Date(Date.now() - 1_000));
    expect((await file(old.id, person)).status).toBe(404);
  });

  it('has a limit per day', async () => {
    const person = await api.register();
    for (let turn = 0; turn < 5; turn++) await ask(person, { kind: 'export' });
    expect((await ask(person, { kind: 'export' })).status).toBe(429);
  });
});

describe('the end of an account', () => {
  it('needs the password and waits, and can be called off', async () => {
    const person = await api.register();
    await api.createFamily(person.accessToken);
    expect((await ask(person, { kind: 'deletion' })).status).toBe(400);
    expect((await ask(person, { kind: 'deletion', password: 'geraden' })).status).toBe(403);

    const before = await overview(person);
    expect(before).toMatchObject({
      blockers: [],
      goesAlong: ['Familie Peeters'],
      deletionDays: 30,
    });
    const response = await askDeletion(person);
    expect(response.status).toBe(201);
    const request = dataRequestSchema.parse(response.json());
    expect(request.status).toBe('scheduled');
    const days = (Date.parse(request.scheduledFor ?? '') - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(30, 1);
    expect(api.mail.sent.findLast(({ to }) => to === person.user.email)?.subject).toMatch(
      /^Je account verdwijnt op /,
    );
    // Nothing changes until then.
    expect((await api.call('GET', '/me', { token: person.accessToken })).status).toBe(200);

    const stranger = await api.register();
    const cancel = ({ accessToken: token }: AuthResponse) =>
      api.call('POST', `/me/data-requests/${request.id}/cancel`, { token });
    expect((await cancel(stranger)).status).toBe(404);
    expect((await cancel(person)).json()).toMatchObject({ status: 'cancelled' });
    expect((await cancel(person)).status).toBe(200);
    expect((await askDeletion(person)).status).toBe(201);
    const log = await api.database.auditLog.findMany({
      where: { actorUserId: person.user.id, resourceType: 'data_request' },
      orderBy: { id: 'asc' },
    });
    expect(log.map(({ action }) => action)).toEqual([
      'account.deletion_requested',
      'account.deletion_cancelled',
      'account.deletion_requested',
    ]);
  });

  it('waits until others have somebody in charge', async () => {
    const [person, child] = [await api.register(), await api.register()];
    const family = await api.createFamily(person.accessToken);
    await api.addFamilyMember(family.id, child.user.id, 'reader');
    expect((await overview(person)).blockers).toEqual([
      { reason: 'account', name: 'Familie Peeters' },
    ]);
    expect((await askDeletion(person)).status).toBe(409);
    // The reader decides nothing, so nothing holds them.
    expect((await overview(child)).blockers).toEqual([]);

    await api.addMember(family.tenantId, child.user.id, 'owner');
    expect((await overview(person)).blockers).toMatchObject([{ reason: 'family' }]);
    await api.database.familyMember.updateMany({
      where: { familyId: family.id, userId: child.user.id },
      data: { role: 'family_admin' },
    });
    expect(await overview(person)).toMatchObject({ blockers: [], goesAlong: [] });
  });

  it('never takes a care home along', async () => {
    const person = await api.register();
    await api.createTenant(person.accessToken, 'care_organization');
    expect((await overview(person)).blockers).toMatchObject([{ reason: 'organization' }]);
  });

  it('stops after five guesses', async () => {
    const person = await api.register();
    for (let turn = 0; turn < 5; turn++) {
      await ask(person, { kind: 'deletion', password: `gok-${turn}` });
    }
    expect((await askDeletion(person)).status).toBe(429);
  });
});
