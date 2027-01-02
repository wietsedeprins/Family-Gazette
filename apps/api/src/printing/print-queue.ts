import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import {
  CANCEL_PRINT_ORDER,
  type CancelPrintJob,
  PRINT_QUEUE,
  SUBMIT_PRINT_ORDER,
  submitJobId,
  type SubmitPrintJob,
} from '@fgos/domain';
import { JobQueue } from '../common/job-queue.js';
import { ENV } from '../infrastructure.js';

/** Hands orders to the worker. It looks for orders without a job itself, so nothing gets lost. */
@Injectable()
export class PrintQueue extends JobQueue<SubmitPrintJob | CancelPrintJob> {
  constructor(@Inject(ENV) env: ApiEnv) {
    super(PRINT_QUEUE, env.REDIS_URL, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
    });
  }

  /** Also after a failure, so what is left of an earlier job makes room. */
  submit(orderId: string, submission: number): Promise<void> {
    return this.addJobAgain(SUBMIT_PRINT_ORDER, submitJobId(orderId, submission), { orderId });
  }

  cancel(job: CancelPrintJob): Promise<void> {
    return this.addJob(CANCEL_PRINT_ORDER, `${CANCEL_PRINT_ORDER}-${job.reference}`, job);
  }
}
