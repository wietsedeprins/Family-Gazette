import { loadEnv } from '@fgos/config';
import { createDatabase } from './index.js';

const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('The demo seed must not run in production.');

const db = createDatabase(env.DATABASE_URL);
try {
  // Idempotent: running the seed twice leaves one demo tenant. Demo users follow in Sprint 1.
  await db.tenant.upsert({
    where: { slug: 'demo-familie' },
    update: {},
    create: { name: 'Demo familie', slug: 'demo-familie', tenantType: 'consumer' },
  });
  console.log('Seed complete: tenant demo-familie');
} finally {
  await db.$disconnect();
}
