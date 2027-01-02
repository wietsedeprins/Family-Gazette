import { NOTIFICATION_QUEUE } from '@fgos/domain';
import { Queue, Worker } from 'bullmq';
import { type NotificationServices, readReceipts, sendNotifications } from './notifications.js';

const ROUND = 'notification-round';

export function createNotificationWorker(
  redisUrl: string,
  services: NotificationServices,
  name = NOTIFICATION_QUEUE,
): Worker {
  return new Worker(
    name,
    async (job) => {
      if (job.name !== ROUND) throw new Error(`Unknown job: ${job.name}`);
      await sendNotifications(services);
      await readReceipts(services);
    },
    { connection: { url: redisUrl, maxRetriesPerRequest: null } },
  );
}

/** Keeps one schedule, however many workers start. */
export async function scheduleNotificationRounds(redisUrl: string): Promise<void> {
  const queue = new Queue(NOTIFICATION_QUEUE, { connection: { url: redisUrl } });
  try {
    await queue.upsertJobScheduler(
      ROUND,
      { every: 30 * 1_000 },
      { name: ROUND, opts: { removeOnComplete: 10, removeOnFail: 10 } },
    );
  } finally {
    await queue.close();
  }
}
