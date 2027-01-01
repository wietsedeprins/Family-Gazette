import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import { MEDIA_QUEUE, PROCESS_MEDIA, type ProcessMediaJob } from '@fgos/domain';
import { Queue } from 'bullmq';
import { ENV } from '../infrastructure.js';

/** Hands photos to the worker. */
@Injectable()
export class MediaQueue implements OnApplicationShutdown {
  private readonly queue: Queue<ProcessMediaJob>;

  constructor(@Inject(ENV) env: ApiEnv) {
    this.queue = new Queue(MEDIA_QUEUE, {
      // Fails at once when Redis is away, so the caller can answer and the client can try again.
      connection: { url: env.REDIS_URL, maxRetriesPerRequest: 1, enableOfflineQueue: false },
      defaultJobOptions: {
        attempts: 4,
        backoff: { type: 'exponential', delay: 1_000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60 },
      },
    });
    // Without a listener an outage would crash the process; readiness reports it instead.
    this.queue.on('error', () => undefined);
  }

  /** The id of the photo is the id of the job, so asking twice gives one job. */
  async add(mediaId: string): Promise<void> {
    await this.queue.waitUntilReady();
    await this.queue.add(PROCESS_MEDIA, { mediaId }, { jobId: mediaId });
  }

  /** A job that used up its attempts stays for inspection and would block a new one. */
  async addAgain(mediaId: string): Promise<void> {
    await this.queue.waitUntilReady();
    await this.queue.remove(mediaId);
    await this.add(mediaId);
  }

  async has(mediaId: string): Promise<boolean> {
    return (await this.queue.getJob(mediaId)) !== undefined;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
