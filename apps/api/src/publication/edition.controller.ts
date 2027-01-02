import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type ApproveEditionRequest,
  type ArrangePageRequest,
  arrangePageRequestSchema,
  approveEditionRequestSchema,
  type ComposeEditionRequest,
  composeEditionRequestSchema,
  type CreateEdition,
  createEditionRequestSchema,
  type DigitalEdition,
  type EditionDetail,
  type EditionPage,
  type EditionPageArrangements,
  type EditionPreview,
  type EditionQuery,
  editionQuerySchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { StorageOrigin } from '../content/storage-origin.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { EditionService } from './edition.service.js';

@Controller()
export class EditionController {
  constructor(@Inject(EditionService) private readonly editions: EditionService) {}

  @Get('families/:familyId/editions')
  @RequireFamily('editions:read')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(editionQuerySchema)) query: EditionQuery,
    @StorageOrigin() origin: string,
  ): Promise<EditionPage> {
    return this.editions.list(family, query, origin);
  }

  @Post('families/:familyId/editions')
  @RequireFamily('editions:manage')
  create(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(createEditionRequestSchema)) body: CreateEdition,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.create(family, body, origin);
  }

  @Get('editions/:editionId')
  @RequireFamily('editions:read')
  get(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.get(family, id, origin);
  }

  @Post('editions/:editionId/compose')
  @HttpCode(202)
  @RequireFamily('editions:manage')
  compose(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @Body(new ZodPipe(composeEditionRequestSchema)) body: ComposeEditionRequest,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.compose(family, id, body, origin);
  }

  @Post('editions/:editionId/approve')
  @HttpCode(202)
  @RequireFamily('editions:manage')
  approve(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @Body(new ZodPipe(approveEditionRequestSchema)) body: ApproveEditionRequest,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.approve(family, id, body, origin);
  }

  @Post('editions/:editionId/render')
  @HttpCode(202)
  @RequireFamily('editions:manage')
  render(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.render(family, id, origin);
  }

  @Post('editions/:editionId/cancel')
  @HttpCode(200)
  @RequireFamily('editions:manage')
  cancel(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.cancel(family, id, origin);
  }

  @Post('editions/:editionId/reopen')
  @RequireFamily('editions:reopen')
  reopen(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.reopen(family, id, origin);
  }

  @Get('editions/:editionId/preview')
  @RequireFamily('editions:manage')
  preview(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<EditionPreview> {
    return this.editions.preview(family, id, origin);
  }

  @Get('editions/:editionId/pages/:page/arrangements')
  @RequireFamily('editions:manage')
  arrangements(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @Param('page', ParseIntPipe) page: number,
    @StorageOrigin() origin: string,
  ): Promise<EditionPageArrangements> {
    return this.editions.arrangements(family, id, page, origin);
  }

  @Put('editions/:editionId/pages/:page/arrangement')
  @HttpCode(202)
  @RequireFamily('editions:manage')
  arrange(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @Param('page', ParseIntPipe) page: number,
    @Body(new ZodPipe(arrangePageRequestSchema)) body: ArrangePageRequest,
    @StorageOrigin() origin: string,
  ): Promise<EditionDetail> {
    return this.editions.arrange(family, id, page, body, origin);
  }

  @Get('editions/:editionId/digital')
  @RequireFamily('editions:read')
  digital(
    @CurrentFamily() family: FamilyAccess,
    @Param('editionId') id: string,
    @StorageOrigin() origin: string,
  ): Promise<DigitalEdition> {
    return this.editions.digital(family, id, origin);
  }
}
