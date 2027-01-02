import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  type PageQuery,
  pageQuerySchema,
  type StartSupportRequest,
  startSupportRequestSchema,
  type SupportAccess,
  type SupportAccessPage,
  type SupportFamily,
  type SupportVisitPage,
} from '@fgos/contracts';
import { Operator, RequirePlatformAdmin } from '../common/platform.guard.js';
import { UuidPipe } from '../common/uuid.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { SupportService } from './support.service.js';

@Controller('admin/support-access')
@RequirePlatformAdmin()
export class SupportController {
  constructor(@Inject(SupportService) private readonly support: SupportService) {}

  @Get()
  list(
    @Operator() operatorId: string,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<SupportAccessPage> {
    return this.support.list(operatorId, query);
  }

  @Post()
  start(
    @Operator() operatorId: string,
    @Body(new ZodPipe(startSupportRequestSchema)) body: StartSupportRequest,
  ): Promise<SupportAccess> {
    return this.support.start(operatorId, body);
  }

  @Get(':supportId/family')
  family(
    @Operator() operatorId: string,
    @Param('supportId', UuidPipe) id: string,
  ): Promise<SupportFamily> {
    return this.support.family(operatorId, id);
  }

  @Post(':supportId/end')
  @HttpCode(200)
  end(
    @Operator() operatorId: string,
    @Param('supportId', UuidPipe) id: string,
  ): Promise<SupportAccess> {
    return this.support.end(operatorId, id);
  }
}

/** The family sees who looked along, and why. */
@Controller('families/:familyId/support-access')
export class SupportVisitController {
  constructor(@Inject(SupportService) private readonly support: SupportService) {}

  @Get()
  @RequireFamily('family:read')
  visits(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<SupportVisitPage> {
    return this.support.visits(family, query);
  }
}
