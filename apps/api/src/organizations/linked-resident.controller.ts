import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import {
  type LinkedResident,
  type LinkedResidentPage,
  type PageQuery,
  pageQuerySchema,
  type UpdateLinkedResidentRequest,
  updateLinkedResidentRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentFamily, RequireFamily } from '../families/family.guard.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { FamilyLinkService } from './family-link.service.js';

/** The residents a family is linked to, seen from the family. */
@Controller('families/:familyId/residents')
export class LinkedResidentController {
  constructor(@Inject(FamilyLinkService) private readonly links: FamilyLinkService) {}

  @Get()
  @RequireFamily('recipients:read')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<LinkedResidentPage> {
    return this.links.listForFamily(family, query);
  }

  @Get(':linkedResidentId')
  @RequireFamily('recipients:read')
  get(
    @CurrentFamily() family: FamilyAccess,
    @Param('linkedResidentId') residentId: string,
  ): Promise<LinkedResident> {
    return this.links.getForFamily(family, residentId);
  }

  @Patch(':linkedResidentId')
  @RequireFamily('recipients:manage')
  update(
    @CurrentFamily() family: FamilyAccess,
    @Param('linkedResidentId') residentId: string,
    @Body(new ZodPipe(updateLinkedResidentRequestSchema)) body: UpdateLinkedResidentRequest,
  ): Promise<LinkedResident> {
    return this.links.updateForFamily(family, residentId, body);
  }

  @Delete(':linkedResidentId')
  @HttpCode(204)
  @RequireFamily('recipients:manage')
  revoke(
    @CurrentFamily() family: FamilyAccess,
    @Param('linkedResidentId') residentId: string,
  ): Promise<void> {
    return this.links.revokeForFamily(family, residentId);
  }
}
