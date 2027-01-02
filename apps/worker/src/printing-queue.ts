import {
  CANCEL_PRINT_ORDER,
  type CancelPrintJob,
  PRINT_QUEUE,
  SUBMIT_PRINT_ORDER,
  submitJobId,
  type SubmitPrintJob,
} from '@fgos/domain';
import { PrintRejected } from '@fgos/integrations';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import {
  cancelAtPrinter,
  findWaitingOrders,
  followPrintOrders,
  forgetWebhookEvents,
  InvalidDocument,
  type PrintingServices,
  removeOldPackages,
  sendPrintNews,
  setPrintOrderAside,
  submitPrintOrder,
} from './printing.js';

const ROUND = 'print-round';

/** The API adds the jobs, with the number of attempts and the pause between them. */
export function createPrintWorker(
  redisUrl: string,
  services: PrintingServices,
  name = PRINT_QUEUE,
): Worker {
  const queue = new Queue(name, { connection: { url: redisUrl, maxRetriesPerRequest: 1 } });
  queue.on('error', () => undefined);
  const worker = new Worker(
    name,
    async (job: Job) => {
      if (job.name === ROUND) return round(services, queue);
      if (job.name === CANCEL_PRINT_ORDER) {
        return cancelAtPrinter(services, job.data as CancelPrintJob);
      }
      if (job.name !== SUBMIT_PRINT_ORDER) throw new Error(`Unknown job: ${job.name}`);
      const { orderId } = job.data as SubmitPrintJob;
      try {
        await submitPrintOrder(services, orderId);
      } catch (error) {
        const permanent = error instanceof PrintRejected || error instanceof InvalidDocument;
        if (permanent) {
          const failure = error instanceof PrintRejected ? 'rejected' : 'invalid';
          await setPrintOrderAside(services, orderId, failure);
          throw new UnrecoverableError(error.message);
        }
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await setPrintOrderAside(services, orderId, 'unavailable');
        }
        throw error;
      }
    },
    { connection: { url: redisUrl, maxRetriesPerRequest: null }, concurrency: 4 },
  );
  worker.on('closed', () => void queue.close());
  return worker;
}

/** What happens every minute. One part that fails does not stop the others. */
async function round(services: PrintingServices, queue: Queue): Promise<void> {
  const results = await Promise.allSettled([
    addWaitingOrders(services, queue),
    followPrintOrders(services).then(() => sendPrintNews(services)),
    removeOldPackages(services),
    forgetWebhookEvents(services),
  ]);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

async function addWaitingOrders(services: PrintingServices, queue: Queue): Promise<void> {
  for (const { id, submission } of await findWaitingOrders(services)) {
    const jobId = submitJobId(id, submission);
    const job = await queue.getJob(jobId);
    if (job && !(await job.isFailed())) continue;
    await job?.remove();
    const data: SubmitPrintJob = { orderId: id };
    await queue.add(SUBMIT_PRINT_ORDER, data, {
      jobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 24 * 60 * 60 },
    });
  }
}

/** Keeps one schedule, however many workers start. */
export async function schedulePrintRounds(redisUrl: string): Promise<void> {
  const queue = new Queue(PRINT_QUEUE, { connection: { url: redisUrl } });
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
