import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import {
  type CreateOrganizationRequest,
  createOrganizationRequestSchema,
  type CreateSiteRequest,
  createSiteRequestSchema,
  type Organization,
  type OrganizationPage,
  type PageQuery,
  pageQuerySchema,
  type Site,
  type SitePage,
  type SiteQuery,
  siteQuerySchema,
  type UpdateOrganizationRequest,
  updateOrganizationRequestSchema,
  type UpdateSiteRequest,
  updateSiteRequestSchema,
} from '@fgos/contracts';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity } from '../identity/auth.guard.js';
import type { OrganizationAccess } from './organization-access.js';
import { CurrentOrganization, RequireOrganization } from './organization.guard.js';
import { OrganizationService } from './organization.service.js';

@Controller('organizations')
export class OrganizationController {
  constructor(@Inject(OrganizationService) private readonly organizations: OrganizationService) {}

  @Get()
  list(
    @CurrentIdentity() { user }: Identity,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<OrganizationPage> {
    return this.organizations.list(user.id, query);
  }

  @Post()
  create(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(createOrganizationRequestSchema)) body: CreateOrganizationRequest,
  ): Promise<Organization> {
    return this.organizations.create(user.id, body);
  }

  @Get(':organizationId')
  @RequireOrganization('member')
  get(@CurrentOrganization() organization: OrganizationAccess): Promise<Organization> {
    return this.organizations.get(organization);
  }

  @Patch(':organizationId')
  @RequireOrganization('manager')
  update(
    @CurrentOrganization() organization: OrganizationAccess,
    @Body(new ZodPipe(updateOrganizationRequestSchema)) body: UpdateOrganizationRequest,
  ): Promise<Organization> {
    return this.organizations.update(organization, body);
  }

  @Get(':organizationId/sites')
  @RequireOrganization('member')
  listSites(
    @CurrentOrganization() organization: OrganizationAccess,
    @Query(new ZodPipe(siteQuerySchema)) query: SiteQuery,
  ): Promise<SitePage> {
    return this.organizations.listSites(organization, query);
  }

  @Post(':organizationId/sites')
  @RequireOrganization('manager')
  createSite(
    @CurrentOrganization() organization: OrganizationAccess,
    @Body(new ZodPipe(createSiteRequestSchema)) body: CreateSiteRequest,
  ): Promise<Site> {
    return this.organizations.createSite(organization, body);
  }

  @Patch(':organizationId/sites/:siteId')
  @RequireOrganization('manager')
  updateSite(
    @CurrentOrganization() organization: OrganizationAccess,
    @Param('siteId') siteId: string,
    @Body(new ZodPipe(updateSiteRequestSchema)) body: UpdateSiteRequest,
  ): Promise<Site> {
    return this.organizations.updateSite(organization, siteId, body);
  }
}
