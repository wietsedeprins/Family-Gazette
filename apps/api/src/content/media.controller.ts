import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  type ContentLimits,
  type CreateUploadRequest,
  createUploadRequestSchema,
  type Media,
  type PhotoEdit,
  photoEditSchema,
  type PhotoEditState,
  type UploadIntent,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { MediaService } from './media.service.js';
import { StorageOrigin } from './storage-origin.js';

@Controller()
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Get('families/:familyId/content-limits')
  @RequireFamily('messages:read')
  limits(@CurrentFamily() family: FamilyAccess): Promise<ContentLimits> {
    return this.media.limits(family);
  }

  @Post('families/:familyId/media')
  @RequireFamily('messages:write')
  createUpload(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(createUploadRequestSchema)) body: CreateUploadRequest,
    @StorageOrigin() origin: string,
  ): Promise<UploadIntent> {
    return this.media.createUpload(family, body, origin);
  }

  @Post('media/:mediaId/complete')
  @HttpCode(200)
  @RequireFamily('messages:write')
  complete(
    @CurrentFamily() family: FamilyAccess,
    @Param('mediaId') mediaId: string,
    @StorageOrigin() origin: string,
  ): Promise<Media> {
    return this.media.complete(family, mediaId, origin);
  }

  @Get('media/:mediaId')
  @RequireFamily('messages:read')
  get(
    @CurrentFamily() family: FamilyAccess,
    @Param('mediaId') mediaId: string,
    @StorageOrigin() origin: string,
  ): Promise<Media> {
    return this.media.get(family, mediaId, origin);
  }

  @Get('media/:mediaId/edit')
  @RequireFamily('messages:write')
  editState(
    @CurrentFamily() family: FamilyAccess,
    @Param('mediaId') mediaId: string,
    @StorageOrigin() origin: string,
  ): Promise<PhotoEditState> {
    return this.media.editState(family, mediaId, origin);
  }

  @Post('media/:mediaId/edits')
  @RequireFamily('messages:write')
  edit(
    @CurrentFamily() family: FamilyAccess,
    @Param('mediaId') mediaId: string,
    @Body(new ZodPipe(photoEditSchema)) body: PhotoEdit,
    @StorageOrigin() origin: string,
  ): Promise<Media> {
    return this.media.edit(family, mediaId, body, origin);
  }
}
