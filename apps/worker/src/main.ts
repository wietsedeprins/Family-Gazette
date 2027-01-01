import { loadWorkerEnv } from '@fgos/config';
import { createDatabase } from '@fgos/database';
import { S3ObjectStorage } from '@fgos/integrations';
import type { Worker } from 'bullmq';
import { createMediaWorker, scheduleCleanUp } from './media-queue.js';
import { createSystemWorker } from './system-queue.js';

const log = (level: string, message: string, extra: object = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), level, message, ...extra }));

const env = loadWorkerEnv();
const database = createDatabase(env.DATABASE_URL);
const storage = S3ObjectStorage.fromEnv(env);
const workers: Worker[] = [
  createSystemWorker(env.REDIS_URL),
  createMediaWorker(env.REDIS_URL, { database, storage }),
];

for (const worker of workers) {
  const queue = worker.name;
  worker.on('ready', () => log('info', 'worker ready', { queue }));
  worker.on('failed', (job, error) =>
    log('error', 'job failed', { queue, jobId: job?.id, job: job?.name, error: error.name }),
  );
  worker.on('error', (error) => log('error', 'worker error', { queue, error: error.name }));
}
scheduleCleanUp(env.REDIS_URL).catch((error: unknown) =>
  log('error', 'clean-up not scheduled', {
    error: error instanceof Error ? error.name : 'unknown',
  }),
);

async function stop(): Promise<void> {
  await Promise.all(workers.map((worker) => worker.close()));
  await database.$disconnect();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop());
