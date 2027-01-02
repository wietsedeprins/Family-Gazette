import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  type CreateDataRequest,
  createDataRequestSchema,
  type DataDownload,
  type DataOverview,
  type DataRequest,
} from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { UuidPipe } from '../common/uuid.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { StorageOrigin } from '../content/storage-origin.js';
import { CurrentIdentity, type Identity } from '../identity/auth.guard.js';
import { PrivacyService } from './privacy.service.js';

const limits = {
  export: { name: 'data-export', max: 5, windowSeconds: 24 * 60 * 60 },
  // Somebody with a borrowed phone could try passwords here.
  deletion: { name: 'account-deletion', max: 5, windowSeconds: 900 },
};

/** Everybody's own data. There is no id of a person in any address, so nobody can ask for another. */
@Controller('me')
export class PrivacyController {
  constructor(
    @Inject(PrivacyService) private readonly privacy: PrivacyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  @Get('data')
  overview(@CurrentIdentity() { user }: Identity): Promise<DataOverview> {
    return this.privacy.overview(user.id);
  }

  @Post('data-requests')
  async create(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(createDataRequestSchema)) body: CreateDataRequest,
  ): Promise<DataRequest> {
    await this.rateLimiter.consume(limits[body.kind], user.id);
    return body.kind === 'export'
      ? this.privacy.askExport(user.id)
      : this.privacy.askDeletion(user.id, body.password);
  }

  @Post('data-requests/:requestId/cancel')
  @HttpCode(200)
  cancel(
    @CurrentIdentity() { user }: Identity,
    @Param('requestId', UuidPipe) id: string,
  ): Promise<DataRequest> {
    return this.privacy.cancelDeletion(user.id, id);
  }

  @Get('data-requests/:requestId/file')
  file(
    @CurrentIdentity() { user }: Identity,
    @Param('requestId', UuidPipe) id: string,
    @StorageOrigin() origin: string,
  ): Promise<DataDownload> {
    return this.privacy.download(user.id, id, origin);
  }
}
