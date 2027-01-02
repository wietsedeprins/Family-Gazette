import {
  COMPOSE_EDITION,
  PUBLICATION_QUEUE,
  type PublicationJob,
  RENDER_EDITION,
} from '@fgos/domain';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { InvalidPages } from './pdf.js';
import {
  composeEdition,
  failEdition,
  type PublicationServices,
  releaseLostEditions,
  renderEdition,
} from './publication.js';

const RELEASE = 'release-lost-editions';

/** The API adds the jobs, with the number of attempts and the pause between them. */
export function createPublicationWorker(
  redisUrl: string,
  services: PublicationServices,
  name = PUBLICATION_QUEUE,
): Worker {
  const work = { [COMPOSE_EDITION]: composeEdition, [RENDER_EDITION]: renderEdition };
  return new Worker(
    name,
    async (job: Job<PublicationJob>) => {
      if (job.name === RELEASE) return releaseLostEditions(services);
      const run = work[job.name as keyof typeof work];
      if (!run) throw new Error(`Unknown job: ${job.name}`);
      const { editionId } = job.data;
      try {
        await run(services, editionId);
      } catch (error) {
        if (error instanceof InvalidPages) {
          await failEdition(services, editionId, 'invalid');
          throw new UnrecoverableError(error.message);
        }
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await failEdition(services, editionId, 'unavailable');
        }
        throw error;
      }
    },
    {
      connection: { url: redisUrl, maxRetriesPerRequest: null },
      // Each edition has a browser of its own, which takes a few hundred MB.
      concurrency: 1,
      lockDuration: 120_000,
    },
  );
}

/** Keeps one schedule, however many workers start. */
export async function scheduleEditionRelease(redisUrl: string): Promise<void> {
  const queue = new Queue(PUBLICATION_QUEUE, { connection: { url: redisUrl } });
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
