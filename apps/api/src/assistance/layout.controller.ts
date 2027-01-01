import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  type LatestLayoutRun,
  type LayoutQuery,
  layoutQuerySchema,
  type LayoutRun,
  type RequestLayout,
  requestLayoutSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { LayoutService } from './layout.service.js';

@Controller()
export class LayoutController {
  constructor(@Inject(LayoutService) private readonly layouts: LayoutService) {}

  @Get('families/:familyId/layout-suggestions')
  @RequireFamily('layout:manage')
  latest(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(layoutQuerySchema)) query: LayoutQuery,
  ): Promise<LatestLayoutRun> {
    return this.layouts.latest(family, query.recipientId);
  }

  @Post('families/:familyId/layout-suggestions')
  @HttpCode(202)
  @RequireFamily('layout:manage')
  request(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(requestLayoutSchema)) body: RequestLayout,
  ): Promise<LayoutRun> {
    return this.layouts.request(family, body);
  }

  @Post('layout-suggestions/:layoutSuggestionId/accept')
  @HttpCode(200)
  @RequireFamily('layout:manage')
  accept(
    @CurrentFamily() family: FamilyAccess,
    @Param('layoutSuggestionId') id: string,
  ): Promise<LayoutRun> {
    return this.layouts.decide(family, id, 'accepted');
  }

  @Post('layout-suggestions/:layoutSuggestionId/reject')
  @HttpCode(200)
  @RequireFamily('layout:manage')
  reject(
    @CurrentFamily() family: FamilyAccess,
    @Param('layoutSuggestionId') id: string,
  ): Promise<LayoutRun> {
    return this.layouts.decide(family, id, 'rejected');
  }
}
