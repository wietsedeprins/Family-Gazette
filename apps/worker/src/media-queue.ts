import { MEDIA_QUEUE, PROCESS_MEDIA, type ProcessMediaJob } from '@fgos/domain';
import { Queue, Worker } from 'bullmq';
import { cleanUpMedia, markFailed, type MediaServices, processMedia } from './media.js';

const CLEAN_UP = 'clean-up';

/** The API adds the jobs, with the number of attempts. */
export function createMediaWorker(
  redisUrl: string,
  services: MediaServices,
  name = MEDIA_QUEUE,
): Worker {
  return new Worker(
    name,
    async (job) => {
      if (job.name === CLEAN_UP) return cleanUpMedia(services);
      if (job.name !== PROCESS_MEDIA) throw new Error(`Unknown job: ${job.name}`);
      const { mediaId } = job.data as ProcessMediaJob;
      try {
        await processMedia(services, mediaId);
      } catch (error) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) await markFailed(services, mediaId);
        throw error;
      }
    },
    {
      connection: { url: redisUrl, maxRetriesPerRequest: null },
      // Each photo takes some hundred MB while it is decoded.
      concurrency: 2,
      lockDuration: 120_000,
    },
  );
}

/** Keeps one schedule, however many workers start. */
export async function scheduleCleanUp(redisUrl: string): Promise<void> {
  const queue = new Queue(MEDIA_QUEUE, { connection: { url: redisUrl } });
  try {
    await queue.upsertJobScheduler(
      CLEAN_UP,
      { every: 60 * 60 * 1_000 },
      { name: CLEAN_UP, opts: { removeOnComplete: 10, removeOnFail: 10 } },
    );
  } finally {
    await queue.close();
  }
}
