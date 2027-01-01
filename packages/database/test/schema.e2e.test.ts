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

it('ties a resident to a site of the same organization, with recorded consent', async () => {
  const newOrganization = async () => {
    const slug = `test-${randomUUID()}`;
    const tenant = await db.tenant.create({
      data: { name: 'Test', slug, tenantType: 'care_organization' },
    });
    const { id } = await db.organization.create({
      data: { tenantId: tenant.id, legalName: 'Test' },
    });
    const site = await db.organizationSite.create({ data: { organizationId: id, name: 'Huis' } });
    return { tenantId: tenant.id, organizationId: id, siteId: site.id };
  };
  const [own, other] = [await newOrganization(), await newOrganization()];
  const user = await db.user.create({
    data: { email: `${randomUUID()}@voorbeeld.be`, displayName: 'Test' },
  });
  const consent = {
    consentGivenBy: 'resident',
    consentRecordedAt: new Date(),
    consentRecordedBy: user.id,
  };
  const add = (extra: object) =>
    db.recipient.create({ data: { ...own, displayName: 'Jeanne', ...extra } });
  await expect(add({})).rejects.toThrow(/recipients_resident_complete/);
  await expect(add({ ...consent, siteId: other.siteId })).rejects.toThrow(/site_id/);
  const { id: recipientId } = await add(consent);

  const family = await db.family.create({
    data: { tenantId: own.tenantId, name: 'Test', slug: 'test', createdBy: user.id },
  });
  const link = db.residentFamilyLink.create({ data: { recipientId, familyId: family.id } });
  await expect(link).rejects.toThrow(/resident_family_links_consent/);

  await db.tenant.deleteMany({ where: { id: { in: [own.tenantId, other.tenantId] } } });
  await db.user.delete({ where: { id: user.id } });
});
