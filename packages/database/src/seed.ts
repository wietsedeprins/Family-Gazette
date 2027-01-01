import { loadEnv } from '@fgos/config';
import { hash } from '@node-rs/argon2';
import { createDatabase } from './index.js';

const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('The demo seed must not run in production.');

const PASSWORD = 'ochtendronde-demo';

const users = [
  { email: 'lotte@demo.local', displayName: 'Lotte Peeters' },
  { email: 'karim@demo.local', displayName: 'Karim Peeters' },
  { email: 'jeanne@demo.local', displayName: 'Jeanne Peeters' },
  { email: 'sofie@demo.local', displayName: 'Sofie De Smet' },
  { email: 'weg@demo.local', displayName: 'Uitgeschakeld account', status: 'disabled' },
];

const tenants = [
  {
    tenant: { name: 'Familie Peeters', slug: 'demo-familie', tenantType: 'consumer' },
    roles: {
      'lotte@demo.local': 'owner',
      'karim@demo.local': 'editor',
      'jeanne@demo.local': 'viewer',
    },
  },
  {
    tenant: { name: 'Huize Linde', slug: 'demo-woonzorg', tenantType: 'care_organization' },
    roles: { 'sofie@demo.local': 'owner', 'lotte@demo.local': 'care_staff' },
  },
];

const familyRoles: Record<string, string> = {
  'lotte@demo.local': 'family_admin',
  'karim@demo.local': 'editor',
  'jeanne@demo.local': 'reader',
};

const recipients = [
  {
    displayName: 'Oma Jeanne',
    postalName: 'Jeanne Peeters',
    addressLine1: 'Lindestraat 12',
    postalCode: '9000',
    city: 'Gent',
  },
  {
    displayName: 'Opa Marcel',
    postalName: 'Marcel Dubois',
    addressLine1: 'Rue des Fleurs 8',
    postalCode: '4000',
    city: 'Liège',
    preferredLocale: 'fr-BE',
    deliveryMode: 'both',
  },
  { displayName: 'Tante Rosa', preferredLocale: 'en-GB', deliveryMode: 'digital' },
];

const db = createDatabase(env.DATABASE_URL);
try {
  // Idempotent: a second run leaves the same accounts and keeps what was changed in them.
  const passwordHash = await hash(PASSWORD);
  const ids = new Map<string, string>();
  for (const user of users) {
    const { id } = await db.user.upsert({
      where: { email: user.email },
      update: {},
      create: { ...user, passwordHash },
    });
    ids.set(user.email, id);
  }
  for (const { tenant, roles } of tenants) {
    const { id: tenantId } = await db.tenant.upsert({
      where: { slug: tenant.slug },
      update: {},
      create: tenant,
    });
    for (const [email, role] of Object.entries(roles)) {
      const userId = ids.get(email);
      if (!userId) throw new Error(`The seed has no user ${email}`);
      await db.tenantMembership.upsert({
        where: { tenantId_userId: { tenantId, userId } },
        update: {},
        create: { tenantId, userId, role },
      });
    }
    if (tenant.tenantType !== 'consumer') continue;

    const createdBy = ids.get('lotte@demo.local') ?? '';
    // The migration may already have made this family out of a Sprint 1 account.
    const { id: familyId } = await db.family.upsert({
      where: { tenantId_slug: { tenantId, slug: tenant.slug } },
      update: {},
      create: { tenantId, slug: tenant.slug, name: tenant.name, createdBy },
    });
    for (const [email, role] of Object.entries(familyRoles)) {
      const userId = ids.get(email);
      if (!userId) throw new Error(`The seed has no user ${email}`);
      await db.familyMember.upsert({
        where: { familyId_userId: { familyId, userId } },
        update: {},
        create: { familyId, userId, role, joinedAt: new Date() },
      });
    }
    if ((await db.recipient.count({ where: { familyId } })) === 0) {
      await db.recipient.createMany({
        data: recipients.map((r) => ({ tenantId, familyId, ...r })),
      });
    }
  }
  console.log(`Seed complete: ${users.length} users, ${tenants.length} tenants`);
} finally {
  await db.$disconnect();
}
