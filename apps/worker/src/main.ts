import { loadWorkerEnv } from '@fgos/config';
import { createDatabase } from '@fgos/database';
import {
  createAiProviders,
  createEmailProvider,
  createPrintProviders,
  createTranslationProviders,
  S3ObjectStorage,
} from '@fgos/integrations';
import type { Worker } from 'bullmq';
import { createAssistanceWorker, scheduleRelease } from './assistance-queue.js';
import { createMediaWorker, scheduleCleanUp } from './media-queue.js';
import { hasBrowser } from './browser.js';
import { createPrintWorker, schedulePrintRounds } from './printing-queue.js';
import { createPublicationWorker, scheduleEditionRelease } from './publication-queue.js';
import { createSystemWorker } from './system-queue.js';

const log = (level: string, message: string, extra: object = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), level, message, ...extra }));

const env = loadWorkerEnv();
const database = createDatabase(env.DATABASE_URL);
const storage = S3ObjectStorage.fromEnv(env);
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
];

for (const worker of workers) {
  const queue = worker.name;
  worker.on('ready', () => log('info', 'worker ready', { queue }));
  worker.on('failed', (job, error) =>
    log('error', 'job failed', { queue, jobId: job?.id, job: job?.name, error: error.name }),
  );
  worker.on('error', (error) => log('error', 'worker error', { queue, error: error.name }));
}
for (const schedule of [
  scheduleCleanUp,
  scheduleRelease,
  scheduleEditionRelease,
  schedulePrintRounds,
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
  await Promise.all(workers.map((worker) => worker.close()));
  await database.$disconnect();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop());
