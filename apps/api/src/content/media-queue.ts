import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import { MEDIA_QUEUE, PROCESS_MEDIA, type ProcessMediaJob } from '@fgos/domain';
import { JobQueue } from '../common/job-queue.js';
import { ENV } from '../infrastructure.js';

/** Hands photos to the worker. */
@Injectable()
export class MediaQueue extends JobQueue<ProcessMediaJob> {
  constructor(@Inject(ENV) env: ApiEnv) {
    super(MEDIA_QUEUE, env.REDIS_URL, {
      attempts: 4,
      backoff: { type: 'exponential', delay: 1_000 },
    });
  }

  add(mediaId: string): Promise<void> {
    return this.addJob(PROCESS_MEDIA, mediaId, { mediaId });
  }

  addAgain(mediaId: string): Promise<void> {
    return this.addJobAgain(PROCESS_MEDIA, mediaId, { mediaId });
  }
}
