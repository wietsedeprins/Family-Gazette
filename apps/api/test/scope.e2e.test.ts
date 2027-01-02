import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runInRequest, enterScope } from '../src/common/request-context.js';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

/** As a handler that the guard let in, but that forgot to say which account it is about. */
const careless = <T>(scope: { tenantId: string; familyId?: string }, work: () => Promise<T>) =>
  new Promise<T>((resolve, reject) => {
    runInRequest('test-scope', () => {
      enterScope(scope);
      work().then(resolve, reject);
    });
  });

describe('row level security', () => {
  it('covers every table with an account or a family', async () => {
    const open = await api.database.$queryRaw<{ name: string }[]>`
      SELECT DISTINCT c.table_name AS name FROM information_schema.columns c
      JOIN pg_class t ON t.relname = c.table_name AND t.relkind = 'r'
      JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = 'public'
      WHERE c.table_schema = 'public' AND NOT t.relrowsecurity
        AND c.column_name IN ('tenant_id', 'family_id', 'recipient_id', 'message_id', 'edition_id',
          'room_id', 'organization_id', 'site_id')`;
    expect(open).toEqual([]);
  });

  it('gives no way to sessions, tokens or requests about data', async () => {
    const reachable = await api.database.$queryRaw<{ name: string }[]>`
      SELECT c.relname AS name FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      WHERE c.relkind = 'r' AND NOT c.relrowsecurity
        AND has_table_privilege('fgos_scoped', c.oid, 'SELECT')`;
    expect(reachable).toEqual([{ name: 'users' }]);
  });

  it('hides another family from a query without a condition', async () => {
    const [mine, theirs] = [await api.register(), await api.register()];
    const [family, other] = [
      await api.createFamily(mine.accessToken),
      await api.createFamily(theirs.accessToken),
    ];
    const write = (familyId: string, tenantId: string, authorId: string) =>
      api.database.message.create({ data: { familyId, tenantId, authorId, body: 'Dag.' } });
    const own = await write(family.id, family.tenantId, mine.user.id);
    const foreign = await write(other.id, other.tenantId, theirs.user.id);
    const scope = { tenantId: family.tenantId, familyId: family.id };

    const seen = await careless(scope, () => api.database.message.findMany({}));
    expect(seen.map(({ id }) => id)).toEqual([own.id]);
    const families = await careless(scope, () => api.database.family.findMany({}));
    expect(families.map(({ id }) => id)).toEqual([family.id]);
    const inside = await careless(scope, () =>
      api.database.$transaction((tx) => tx.subscription.findMany({})),
    );
    expect(inside.map(({ familyId }) => familyId)).toEqual([family.id]);

    const change = () =>
      api.database.message.updateMany({ where: { id: foreign.id }, data: { body: 'Weg.' } });
    expect(await careless(scope, change)).toEqual({ count: 0 });
    await expect(
      careless(scope, () => write(other.id, other.tenantId, mine.user.id)),
    ).rejects.toThrow(/row-level security/);
    await expect(careless(scope, () => api.database.session.findMany({}))).rejects.toThrow();
  });

  it('keeps two families of one account apart', async () => {
    const { accessToken, user } = await api.register();
    const family = await api.createFamily(accessToken);
    const second = await api.database.family.create({
      data: { tenantId: family.tenantId, name: 'Tweede', slug: 'tweede', createdBy: user.id },
    });
    const scope = { tenantId: family.tenantId };
    const all = await careless(scope, () => api.database.family.findMany({}));
    expect(all).toHaveLength(2);
    const one = await careless({ ...scope, familyId: second.id }, () =>
      api.database.family.findMany({}),
    );
    expect(one.map(({ id }) => id)).toEqual([second.id]);
  });

  it('takes the scope in real requests', async () => {
    const { accessToken } = await api.register();
    const family = await api.createFamily(accessToken);
    await api.database.recipient.create({
      data: { tenantId: family.tenantId, familyId: family.id, displayName: 'Oma Jeanne' },
    });
    const list = async () => {
      const path = `/families/${family.id}/recipients`;
      const response = await api.call('GET', path, { token: accessToken });
      return response.json<{ items: unknown[] }>().items;
    };
    expect(await list()).toHaveLength(1);
    // Closes one more door, for this family only. A request that skipped the role would not notice.
    await api.database.$executeRawUnsafe(
      `CREATE POLICY test_closed ON recipients AS RESTRICTIVE TO fgos_scoped
       USING (family_id IS DISTINCT FROM '${family.id}')`,
    );
    try {
      expect(await list()).toEqual([]);
    } finally {
      await api.database.$executeRaw`DROP POLICY test_closed ON recipients`;
    }
  });
});
