import { DATA_QUEUE, EXPORT_DATA, type ExportDataJob } from '@fgos/domain';
import { Queue, Worker } from 'bullmq';
import { deleteDueAccounts } from './account-deletion.js';
import { exportData, failExport, type PrivacyServices } from './data-export.js';
import { applyRetention } from './retention.js';

const ROUND = 'privacy-round';

/** The API adds the exports, with the number of attempts. */
export function createDataWorker(
  redisUrl: string,
  services: PrivacyServices,
  name = DATA_QUEUE,
): Worker {
  return new Worker(
    name,
    async (job) => {
      if (job.name === ROUND) {
        const results = await Promise.allSettled([
          deleteDueAccounts(services),
          applyRetention(services),
          failLostExports(services),
        ]);
        const failed = results.find(({ status }) => status === 'rejected');
        if (failed?.status === 'rejected') throw failed.reason;
        return;
      }
      if (job.name !== EXPORT_DATA) throw new Error(`Unknown job: ${job.name}`);
      const { requestId } = job.data as ExportDataJob;
      try {
        await exportData(services, requestId);
      } catch (error) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) await failExport(services, requestId);
        throw error;
      }
    },
    { connection: { url: redisUrl, maxRetriesPerRequest: null }, lockDuration: 120_000 },
  );
}

/** Work that got lost would otherwise keep the person from asking again. */
async function failLostExports({ database }: PrivacyServices, now = new Date()): Promise<void> {
  await database.dataRequest.updateMany({
    where: {
      kind: 'export',
      status: 'queued',
      createdAt: { lt: new Date(now.getTime() - 6 * 60 * 60 * 1_000) },
    },
    data: { status: 'failed', completedAt: now },
  });
}

/** Keeps one schedule, however many workers start. */
export async function schedulePrivacyRounds(redisUrl: string): Promise<void> {
  const queue = new Queue(DATA_QUEUE, { connection: { url: redisUrl } });
  try {
    await queue.upsertJobScheduler(
      ROUND,
      { every: 60 * 60 * 1_000 },
      { name: ROUND, opts: { removeOnComplete: 10, removeOnFail: 10 } },
    );
  } finally {
    await queue.close();
  }
}
