import { loadEnv } from '@fgos/config';
import { createSystemWorker } from './system-queue.js';

const log = (level: string, message: string, extra: object = {}) =>
  console.log(JSON.stringify({ time: new Date().toISOString(), level, message, ...extra }));

const worker = createSystemWorker(loadEnv().REDIS_URL);
worker.on('ready', () => log('info', 'worker ready'));
worker.on('failed', (job) => log('error', 'job failed', { jobId: job?.id, job: job?.name }));
worker.on('error', (error) => log('error', 'worker error', { error: error.name }));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void worker.close().then(() => process.exit(0)));
}
