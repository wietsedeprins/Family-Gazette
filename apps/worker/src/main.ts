import { loadWorkerEnv } from '@fgos/config';
import { createDatabase } from '@fgos/database';
import {
  createAiProviders,
  createEmailProvider,
  createPaymentProviders,
  createPrintProviders,
  createPushProvider,
  createTranslationProviders,
  S3ObjectStorage,
} from '@fgos/integrations';
import type { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { createBillingWorker, scheduleBillingRounds } from './billing-queue.js';
import { createAssistanceWorker, scheduleRelease } from './assistance-queue.js';
import { createDataWorker, schedulePrivacyRounds } from './data-queue.js';
import { createMediaWorker, scheduleCleanUp } from './media-queue.js';
import { hasBrowser } from './browser.js';
import { type Log, Observability } from './observability.js';
import { createNotificationWorker, scheduleNotificationRounds } from './notification-queue.js';
import { createPrintWorker, schedulePrintRounds } from './printing-queue.js';
import { createPublicationWorker, scheduleEditionRelease } from './publication-queue.js';
import { createReminderWorker, scheduleReminderRounds } from './reminder-queue.js';
import { createSystemWorker } from './system-queue.js';

const log: Log = (level, message, extra = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), level, message, ...extra }));

const env = loadWorkerEnv();
const database = createDatabase(env.DATABASE_URL);
const storage = S3ObjectStorage.fromEnv(env);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
// Without a listener an outage would crash the process; the next round tries again.
redis.on('error', () => undefined);
const workers: Worker[] = [
  createSystemWorker(env.REDIS_URL),
  createMediaWorker(env.REDIS_URL, { database, storage }),
  createAssistanceWorker(env.REDIS_URL, {
    database,
    translators: createTranslationProviders(env.TRANSLATION_PROVIDER),
    assistants: createAiProviders(env.AI_PROVIDER),
    limits: {
      timeoutMs: env.ASSISTANCE_TIMEOUT * 1_000,
      monthlyBudgetMicros: env.ASSISTANCE_MONTHLY_BUDGET_CENTS * 10_000,
      attempts: 2,
      pauseMs: 500,
    },
  }),
  createPublicationWorker(env.REDIS_URL, {
    database,
    storage,
    printProvider: env.PRINT_PROVIDER,
    browserPath: env.PDF_BROWSER_PATH,
  }),
  createPrintWorker(env.REDIS_URL, {
    database,
    storage,
    providers: createPrintProviders(env, storage),
    email: createEmailProvider(env),
    appUrl: env.APP_URL,
    browserPath: env.PDF_BROWSER_PATH,
  }),
  createBillingWorker(env.REDIS_URL, {
    database,
    providers: createPaymentProviders(env, redis),
    catalogue: env.catalogue,
    email: createEmailProvider(env),
    appUrl: env.APP_URL,
    giftCodeSecret: env.GIFT_CODE_SECRET,
    office: env.CONTACT_EMAIL ?? env.SMTP_FROM,
  }),
  createDataWorker(env.REDIS_URL, {
    database,
    storage,
    email: createEmailProvider(env),
    appUrl: env.APP_URL,
    periods: env,
    browserPath: env.PDF_BROWSER_PATH,
  }),
  createReminderWorker(env.REDIS_URL, {
    database,
    email: createEmailProvider(env),
    appUrl: env.APP_URL,
  }),
  createNotificationWorker(env.REDIS_URL, { database, push: createPushProvider(env) }),
];

const observability = new Observability({
  database,
  redis,
  redisUrl: env.REDIS_URL,
  token: env.METRICS_TOKEN,
});
for (const worker of workers) observability.watch(worker, log);
if (env.WORKER_PORT > 0) observability.listen(env.WORKER_PORT, log);
for (const schedule of [
  scheduleCleanUp,
  scheduleRelease,
  scheduleEditionRelease,
  schedulePrintRounds,
  scheduleBillingRounds,
  schedulePrivacyRounds,
  scheduleReminderRounds,
  scheduleNotificationRounds,
]) {
  schedule(env.REDIS_URL).catch((error: unknown) =>
    log('error', 'clean-up not scheduled', {
      error: error instanceof Error ? error.name : 'unknown',
    }),
  );
}

if (!hasBrowser(env.PDF_BROWSER_PATH)) {
  log('warn', 'no browser to make gazettes with; run: pnpm browser:install');
}

async function stop(): Promise<void> {
  await Promise.all([observability.close(), ...workers.map((worker) => worker.close())]);
  redis.disconnect();
  await database.$disconnect();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop());
