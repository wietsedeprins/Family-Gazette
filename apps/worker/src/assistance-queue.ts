import { ASSISTANCE_QUEUE, type AssistanceJob, SUGGEST_LAYOUT, TRANSLATE } from '@fgos/domain';
import { type Job, Queue, Worker } from 'bullmq';
import {
  type AssistanceServices,
  failLayout,
  failTranslation,
  releaseLostWork,
  suggestLayout,
  translateMessage,
} from './assistance.js';

const RELEASE = 'release-lost-work';

/** The API adds the jobs, with the number of attempts and the pause between them. */
export function createAssistanceWorker(
  redisUrl: string,
  services: AssistanceServices,
  name = ASSISTANCE_QUEUE,
): Worker {
  const work = {
    [TRANSLATE]: { run: translateMessage, giveUp: failTranslation },
    [SUGGEST_LAYOUT]: { run: suggestLayout, giveUp: failLayout },
  };
  return new Worker(
    name,
    async (job: Job<AssistanceJob>) => {
      if (job.name === RELEASE) return releaseLostWork(services);
      const task = work[job.name as keyof typeof work];
      if (!task) throw new Error(`Unknown job: ${job.name}`);
      try {
        await task.run(services, job.data.id);
      } catch (error) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await task.giveUp(services, job.data.id);
        }
        throw error;
      }
    },
    {
      connection: { url: redisUrl, maxRetriesPerRequest: null },
      // These jobs mostly wait for someone else.
      concurrency: 10,
      lockDuration: 120_000,
    },
  );
}

/** Keeps one schedule, however many workers start. */
export async function scheduleRelease(redisUrl: string): Promise<void> {
  const queue = new Queue(ASSISTANCE_QUEUE, { connection: { url: redisUrl } });
  try {
    await queue.upsertJobScheduler(
      RELEASE,
      { every: 60 * 60 * 1_000 },
      { name: RELEASE, opts: { removeOnComplete: 10, removeOnFail: 10 } },
    );
  } finally {
    await queue.close();
  }
}
