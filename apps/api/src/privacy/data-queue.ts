import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import { DATA_QUEUE, EXPORT_DATA, type ExportDataJob } from '@fgos/domain';
import { JobQueue } from '../common/job-queue.js';
import { ENV } from '../infrastructure.js';

/** Hands exports to the worker. It looks for accounts to delete by itself. */
@Injectable()
export class DataQueue extends JobQueue<ExportDataJob> {
  constructor(@Inject(ENV) env: ApiEnv) {
    super(DATA_QUEUE, env.REDIS_URL, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 30_000 },
    });
  }

  export(requestId: string): Promise<void> {
    return this.addJob(EXPORT_DATA, requestId, { requestId });
  }
}
