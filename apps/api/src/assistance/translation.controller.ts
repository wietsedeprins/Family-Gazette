import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import {
  type AssistanceSettings,
  type RequestTranslations,
  requestTranslationsSchema,
  type ReviewTranslationRequest,
  reviewTranslationRequestSchema,
  type Translation,
  type TranslationList,
  type TranslationOverview,
  type TranslationOverviewQuery,
  translationOverviewQuerySchema,
  type UpdateTranslationRequest,
  updateTranslationRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { StorageOrigin } from '../content/storage-origin.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { TranslationService } from './translation.service.js';

@Controller()
export class TranslationController {
  constructor(@Inject(TranslationService) private readonly translations: TranslationService) {}

  @Get('families/:familyId/assistance')
  @RequireFamily('messages:read')
  settings(@CurrentFamily() family: FamilyAccess): Promise<AssistanceSettings> {
    return this.translations.settings(family);
  }

  @Get('families/:familyId/translations')
  @RequireFamily('messages:read')
  overview(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(translationOverviewQuerySchema)) query: TranslationOverviewQuery,
    @StorageOrigin() origin: string,
  ): Promise<TranslationOverview> {
    return this.translations.overview(family, query, origin);
  }

  @Get('messages/:messageId/translations')
  @RequireFamily('messages:read')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Param('messageId') id: string,
  ): Promise<TranslationList> {
    return this.translations.list(family, id);
  }

  @Post('messages/:messageId/translations')
  @HttpCode(202)
  @RequireFamily('messages:write')
  request(
    @CurrentFamily() family: FamilyAccess,
    @Param('messageId') id: string,
    @Body(new ZodPipe(requestTranslationsSchema)) body: RequestTranslations,
  ): Promise<TranslationList> {
    return this.translations.request(family, id, body);
  }

  @Patch('translations/:translationId')
  @RequireFamily('messages:write')
  update(
    @CurrentFamily() family: FamilyAccess,
    @Param('translationId') id: string,
    @Body(new ZodPipe(updateTranslationRequestSchema)) body: UpdateTranslationRequest,
  ): Promise<Translation> {
    return this.translations.update(family, id, body);
  }

  @Post('translations/:translationId/approve')
  @HttpCode(200)
  @RequireFamily('messages:write')
  approve(
    @CurrentFamily() family: FamilyAccess,
    @Param('translationId') id: string,
    @Body(new ZodPipe(reviewTranslationRequestSchema)) body: ReviewTranslationRequest,
  ): Promise<Translation> {
    return this.translations.approve(family, id, body.updatedAt);
  }

  @Post('translations/:translationId/withdraw')
  @HttpCode(200)
  @RequireFamily('messages:write')
  withdraw(
    @CurrentFamily() family: FamilyAccess,
    @Param('translationId') id: string,
    @Body(new ZodPipe(reviewTranslationRequestSchema)) body: ReviewTranslationRequest,
  ): Promise<Translation> {
    return this.translations.withdraw(family, id, body.updatedAt);
  }
}
