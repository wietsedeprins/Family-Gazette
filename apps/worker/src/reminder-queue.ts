import { REMINDER_QUEUE } from '@fgos/domain';
import { Queue, Worker } from 'bullmq';
import { type ReminderServices, remindOfClosing } from './reminders.js';

const ROUND = 'reminder-round';

export function createReminderWorker(
  redisUrl: string,
  services: ReminderServices,
  name = REMINDER_QUEUE,
): Worker {
  return new Worker(
    name,
    async (job) => {
      if (job.name !== ROUND) throw new Error(`Unknown job: ${job.name}`);
      await remindOfClosing(services);
    },
    { connection: { url: redisUrl, maxRetriesPerRequest: null } },
  );
}

/** Keeps one schedule, however many workers start. */
export async function scheduleReminderRounds(redisUrl: string): Promise<void> {
  const queue = new Queue(REMINDER_QUEUE, { connection: { url: redisUrl } });
  try {
    await queue.upsertJobScheduler(
      ROUND,
      { every: 30 * 60 * 1_000 },
      { name: ROUND, opts: { removeOnComplete: 10, removeOnFail: 10 } },
    );
  } finally {
    await queue.close();
  }
}
