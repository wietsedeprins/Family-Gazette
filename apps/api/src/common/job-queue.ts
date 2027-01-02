import type { OnApplicationShutdown } from '@nestjs/common';
import { Queue, type JobsOptions } from 'bullmq';
import { currentCorrelationId } from './request-context.js';

/** Hands work to the worker. The id of the row it is about is the id of the job. */
export abstract class JobQueue<Data extends object> implements OnApplicationShutdown {
  private readonly queue: Queue;

  protected constructor(name: string, redisUrl: string, options: JobsOptions) {
    this.queue = new Queue(name, {
      // Fails at once when Redis is away, so the caller can answer and the client can try again.
      connection: { url: redisUrl, maxRetriesPerRequest: 1, enableOfflineQueue: false },
      defaultJobOptions: {
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60 },
        ...options,
      },
    });
    // Without a listener an outage would crash the process; readiness reports it instead.
    this.queue.on('error', () => undefined);
  }

  /** Asking twice gives one job. */
  protected async addJob(name: string, id: string, data: Data): Promise<void> {
    await this.queue.waitUntilReady();
    const correlationId = currentCorrelationId();
    await this.queue.add(name, { ...data, ...(correlationId && { correlationId }) }, { jobId: id });
  }

  /** A job that used up its attempts stays for inspection and would block a new one. */
  protected async addJobAgain(name: string, id: string, data: Data): Promise<void> {
    await this.queue.waitUntilReady();
    await this.queue.remove(id);
    await this.addJob(name, id, data);
  }

  async has(id: string): Promise<boolean> {
    return (await this.queue.getJob(id)) !== undefined;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
