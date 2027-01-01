import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnv } from '@fgos/config';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createDatabase, type PrismaClient } from '../src/index.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

let db: PrismaClient;
beforeAll(() => {
  db = createDatabase(loadEnv().DATABASE_URL);
});
afterAll(() => db.$disconnect());

it('maps the migrated tables', async () => {
  const slug = `test-${randomUUID()}`;
  const tenant = await db.tenant.create({ data: { name: 'Test', slug, tenantType: 'consumer' } });
  expect(tenant).toMatchObject({ status: 'active', defaultLocale: 'nl-BE' });
  await db.tenant.delete({ where: { id: tenant.id } });
});

it('keeps the database check constraints', async () => {
  const data = { name: 'Test', slug: `test-${randomUUID()}`, tenantType: 'unknown' };
  await expect(db.tenant.create({ data })).rejects.toThrow(/tenants_tenant_type_check/);
});
