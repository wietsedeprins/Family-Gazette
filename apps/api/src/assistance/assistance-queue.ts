import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import { ASSISTANCE_QUEUE, type AssistanceJob, SUGGEST_LAYOUT, TRANSLATE } from '@fgos/domain';
import { JobQueue } from '../common/job-queue.js';
import { ENV } from '../infrastructure.js';

/** Hands translations and layout suggestions to the worker, which alone talks to providers. */
@Injectable()
export class AssistanceQueue extends JobQueue<AssistanceJob> {
  constructor(@Inject(ENV) env: ApiEnv) {
    super(ASSISTANCE_QUEUE, env.REDIS_URL, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
    });
  }

  translate(id: string, again: boolean): Promise<void> {
    return again ? this.addJobAgain(TRANSLATE, id, { id }) : this.addJob(TRANSLATE, id, { id });
  }

  suggestLayout(id: string): Promise<void> {
    return this.addJob(SUGGEST_LAYOUT, id, { id });
  }
}
