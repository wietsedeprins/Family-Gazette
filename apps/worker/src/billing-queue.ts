import { BILLING_QUEUE } from '@fgos/domain';
import { Queue, Worker } from 'bullmq';
import {
  type BillingServices,
  closeEmptyPayments,
  endSubscriptions,
  followPayments,
  planRenewals,
  sendGifts,
  sendPaymentNews,
  submitRenewals,
} from './billing.js';
import { acknowledgeWithdrawals, handOverWithdrawals, refundWithdrawals } from './withdrawals.js';

const ROUND = 'billing-round';

export function createBillingWorker(
  redisUrl: string,
  services: BillingServices,
  name = BILLING_QUEUE,
): Worker {
  return new Worker(
    name,
    async (job) => {
      if (job.name !== ROUND) throw new Error(`Unknown job: ${job.name}`);
      await round(services);
    },
    { connection: { url: redisUrl, maxRetriesPerRequest: null } },
  );
}

/**
 * What happens every minute, in this order: what was paid meanwhile counts before anything is
 * charged or ended. One part that fails does not stop the others.
 */
export async function round(services: BillingServices, now = new Date()): Promise<void> {
  const parts = [
    // Somebody waits for the proof that we received it.
    acknowledgeWithdrawals,
    refundWithdrawals,
    handOverWithdrawals,
    followPayments,
    closeEmptyPayments,
    planRenewals,
    submitRenewals,
    endSubscriptions,
    sendGifts,
    sendPaymentNews,
  ];
  let failure: unknown;
  for (const part of parts) {
    await part(services, now).catch((error: unknown) => {
      failure ??= error;
    });
  }
  if (failure) throw failure;
}

/** Keeps one schedule, however many workers start. */
export async function scheduleBillingRounds(redisUrl: string): Promise<void> {
  const queue = new Queue(BILLING_QUEUE, { connection: { url: redisUrl } });
  try {
    await queue.upsertJobScheduler(
      ROUND,
      { every: 60_000 },
      { name: ROUND, opts: { removeOnComplete: 10, removeOnFail: 10 } },
    );
  } finally {
    await queue.close();
  }
}
