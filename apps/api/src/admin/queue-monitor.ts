import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { AdminOverview } from '@fgos/contracts';
import { workQueues } from '@fgos/domain';
import { Queue } from 'bullmq';
import { ENV } from '../infrastructure.js';

/** Looks at the work that waits for the worker, and never touches it. */
@Injectable()
export class QueueMonitor implements OnApplicationShutdown {
  private readonly queues: Queue[];

  constructor(@Inject(ENV) env: ApiEnv) {
    this.queues = workQueues.map((name) => {
      const queue = new Queue(name, {
        connection: { url: env.REDIS_URL, maxRetriesPerRequest: 1, enableOfflineQueue: false },
      });
      // Without a listener an outage would crash the process.
      queue.on('error', () => undefined);
      return queue;
    });
  }

  async counts(): Promise<AdminOverview['queues']> {
    try {
      return await Promise.all(
        this.queues.map(async (queue) => {
          const {
            waiting = 0,
            prioritized = 0,
            active = 0,
            failed = 0,
          } = await queue.getJobCounts('waiting', 'prioritized', 'active', 'failed');
          return { name: queue.name, waiting: waiting + prioritized, active, failed };
        }),
      );
    } catch {
      return null;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.queues.map((queue) => queue.close()));
  }
}
