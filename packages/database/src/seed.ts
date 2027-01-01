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
  }
  console.log(`Seed complete: ${users.length} users, ${tenants.length} tenants`);
} finally {
  await db.$disconnect();
}
