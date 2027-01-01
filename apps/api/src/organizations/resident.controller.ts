import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CreateResidentRequest,
  createResidentRequestSchema,
  type FamilyLinkPage,
  type FamilyLinkQuery,
  familyLinkQuerySchema,
  type Resident,
  type ResidentPage,
  type ResidentQuery,
  residentQuerySchema,
  type UpdateResidentRequest,
  updateResidentRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { FamilyLinkService } from './family-link.service.js';
import type { OrganizationAccess, ResidentAccess } from './organization-access.js';
import {
  CurrentOrganization,
  CurrentResident,
  RequireOrganization,
  RequireResident,
} from './organization.guard.js';
import { ResidentService } from './resident.service.js';

@Controller()
export class ResidentController {
  constructor(
    @Inject(ResidentService) private readonly residents: ResidentService,
    @Inject(FamilyLinkService) private readonly links: FamilyLinkService,
  ) {}

  @Get('organizations/:organizationId/residents')
  @RequireOrganization('member')
  list(
    @CurrentOrganization() organization: OrganizationAccess,
    @Query(new ZodPipe(residentQuerySchema)) query: ResidentQuery,
  ): Promise<ResidentPage> {
    return this.residents.list(organization, query);
  }

  /** Open to every member; the service checks the role at the site in the body. */
  @Post('organizations/:organizationId/residents')
  @RequireOrganization('member')
  create(
    @CurrentOrganization() organization: OrganizationAccess,
    @Body(new ZodPipe(createResidentRequestSchema)) body: CreateResidentRequest,
  ): Promise<Resident> {
    return this.residents.create(organization, body);
  }

  @Get('residents/:residentId')
  @RequireResident('residents:read')
  get(@CurrentResident() resident: ResidentAccess): Promise<Resident> {
    return this.residents.get(resident);
  }

  @Patch('residents/:residentId')
  @RequireResident('residents:manage')
  update(
    @CurrentResident() resident: ResidentAccess,
    @Body(new ZodPipe(updateResidentRequestSchema)) body: UpdateResidentRequest,
  ): Promise<Resident> {
    return this.residents.update(resident, body);
  }

  @Delete('residents/:residentId')
  @HttpCode(204)
  @RequireResident('residents:manage')
  archive(@CurrentResident() resident: ResidentAccess): Promise<void> {
    return this.residents.archive(resident);
  }

  @Get('residents/:residentId/family-links')
  @RequireResident('residents:read')
  listLinks(
    @CurrentResident() resident: ResidentAccess,
    @Query(new ZodPipe(familyLinkQuerySchema)) query: FamilyLinkQuery,
  ): Promise<FamilyLinkPage> {
    return this.links.listForResident(resident, query);
  }

  @Delete('residents/:residentId/family-links/:linkId')
  @HttpCode(204)
  @RequireResident('residents:manage')
  revokeLink(
    @CurrentResident() resident: ResidentAccess,
    @Param('linkId') linkId: string,
  ): Promise<void> {
    return this.links.revokeForResident(resident, linkId);
  }
}
