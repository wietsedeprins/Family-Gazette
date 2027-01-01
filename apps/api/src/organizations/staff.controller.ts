import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type CreateStaffInvitationRequest,
  createStaffInvitationRequestSchema,
  type PageQuery,
  pageQuerySchema,
  type SentStaffInvitation,
  type SetStaffSitesRequest,
  setStaffSitesRequestSchema,
  type StaffInvitationPage,
  type StaffMember,
  type StaffMemberPage,
} from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { OrganizationAccess } from './organization-access.js';
import { CurrentOrganization, RequireOrganization } from './organization.guard.js';
import { StaffService } from './staff.service.js';

const limits = {
  send: { name: 'staff-invite', max: 50, windowSeconds: 3_600 },
  resend: { name: 'staff-invite-resend', max: 5, windowSeconds: 86_400 },
};

@Controller('organizations/:organizationId')
export class StaffController {
  constructor(
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  @Get('staff')
  @RequireOrganization('manager')
  list(
    @CurrentOrganization() organization: OrganizationAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<StaffMemberPage> {
    return this.staff.list(organization, query);
  }

  @Put('staff/:memberId/sites')
  @RequireOrganization('manager')
  setSites(
    @CurrentOrganization() organization: OrganizationAccess,
    @Param('memberId') memberId: string,
    @Body(new ZodPipe(setStaffSitesRequestSchema)) body: SetStaffSitesRequest,
  ): Promise<StaffMember> {
    return this.staff.setSites(organization, memberId, body);
  }

  @Delete('staff/:memberId')
  @HttpCode(204)
  @RequireOrganization('manager')
  remove(
    @CurrentOrganization() organization: OrganizationAccess,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    return this.staff.remove(organization, memberId);
  }

  @Get('staff-invitations')
  @RequireOrganization('manager')
  listInvitations(
    @CurrentOrganization() organization: OrganizationAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<StaffInvitationPage> {
    return this.staff.listInvitations(organization, query);
  }

  @Post('staff-invitations')
  @RequireOrganization('manager')
  async invite(
    @CurrentOrganization() organization: OrganizationAccess,
    @Body(new ZodPipe(createStaffInvitationRequestSchema)) body: CreateStaffInvitationRequest,
  ): Promise<SentStaffInvitation> {
    await this.rateLimiter.consume(limits.send, organization.userId);
    return this.staff.invite(organization, body);
  }

  @Post('staff-invitations/:invitationId/resend')
  @HttpCode(200)
  @RequireOrganization('manager')
  async resend(
    @CurrentOrganization() organization: OrganizationAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<SentStaffInvitation> {
    await this.rateLimiter.consume(limits.send, organization.userId);
    await this.rateLimiter.consume(limits.resend, `${organization.organizationId} ${invitationId}`);
    return this.staff.resend(organization, invitationId);
  }

  @Delete('staff-invitations/:invitationId')
  @HttpCode(204)
  @RequireOrganization('manager')
  revokeInvitation(
    @CurrentOrganization() organization: OrganizationAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    return this.staff.revokeInvitation(organization, invitationId);
  }
}
