import { Queue, Worker } from 'bullmq';

export const SYSTEM_QUEUE = 'system';

/** Retries with exponential backoff; exhausted jobs stay in the failed set for inspection. */
export function createSystemQueue(redisUrl: string, name = SYSTEM_QUEUE): Queue {
  return new Queue(name, {
    connection: { url: redisUrl },
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 1_000 },
      removeOnComplete: 100,
    },
  });
}

/** The ping job proves that the queue and the worker are connected; real jobs come per sprint. */
export function createSystemWorker(redisUrl: string, name = SYSTEM_QUEUE): Worker {
  return new Worker(
    name,
    async (job) => {
      if (job.name === 'ping') return 'pong';
      throw new Error(`Unknown job: ${job.name}`);
    },
    { connection: { url: redisUrl, maxRetriesPerRequest: null } },
  );
}
