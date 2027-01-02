import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import {
  COMPOSE_EDITION,
  PUBLICATION_QUEUE,
  type PublicationJob,
  RENDER_EDITION,
} from '@fgos/domain';
import { JobQueue } from '../common/job-queue.js';
import { ENV } from '../infrastructure.js';

/** Hands the drawing of pages to the worker, which has the browser for it. */
@Injectable()
export class PublicationQueue extends JobQueue<PublicationJob> {
  constructor(@Inject(ENV) env: ApiEnv) {
    super(PUBLICATION_QUEUE, env.REDIS_URL, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
    });
  }

  compose(editionId: string): Promise<void> {
    return this.addJob(COMPOSE_EDITION, `compose-${editionId}`, { editionId });
  }

  /** Again after a failure as well, so what is left of an earlier job makes room. */
  render(editionId: string): Promise<void> {
    return this.addJobAgain(RENDER_EDITION, `render-${editionId}`, { editionId });
  }
}
