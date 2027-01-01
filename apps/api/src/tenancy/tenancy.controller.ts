import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Ip,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AcceptInvitationRequest,
  acceptInvitationRequestSchema,
  type ChangeRoleRequest,
  changeRoleRequestSchema,
  type CreateInvitationRequest,
  createInvitationRequestSchema,
  type CreateTenantRequest,
  createTenantRequestSchema,
  type Invitation,
  type PageQuery,
  pageQuerySchema,
  type StaffInvitationPreview,
  type Tenant,
  type TenantMember,
  type TenantMemberPage,
  type TenantPage,
  type UpdateTenantRequest,
  updateTenantRequestSchema,
} from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity, Public } from '../identity/auth.guard.js';
import { InvitationService } from './invitation.service.js';
import { type Membership, MembershipService } from './membership.service.js';
import { CurrentMembership, RequireTenant } from './tenant.guard.js';
import { TenantService } from './tenant.service.js';

const inviteLimit = { name: 'invite', max: 50, windowSeconds: 3_600 };
const previewLimit = { name: 'invite-preview', max: 60, windowSeconds: 900 };
const acceptLimit = { name: 'invite-accept', max: 20, windowSeconds: 900 };

@Controller()
export class TenancyController {
  constructor(
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(MembershipService) private readonly memberships: MembershipService,
    @Inject(InvitationService) private readonly invitations: InvitationService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  @Get('tenants')
  list(
    @CurrentIdentity() { user }: Identity,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<TenantPage> {
    return this.tenants.list(user.id, query);
  }

  @Post('tenants')
  create(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(createTenantRequestSchema)) body: CreateTenantRequest,
  ): Promise<Tenant> {
    return this.tenants.create(user.id, body);
  }

  @Get('tenants/:tenantId')
  @RequireTenant('tenant:read')
  get(@CurrentMembership() membership: Membership): Promise<Tenant> {
    return this.tenants.get(membership);
  }

  @Patch('tenants/:tenantId')
  @RequireTenant('settings:manage')
  update(
    @CurrentMembership() membership: Membership,
    @Body(new ZodPipe(updateTenantRequestSchema)) body: UpdateTenantRequest,
  ): Promise<Tenant> {
    return this.tenants.update(membership, body);
  }

  @Get('tenants/:tenantId/members')
  @RequireTenant('members:read')
  listMembers(
    @CurrentMembership() membership: Membership,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<TenantMemberPage> {
    return this.memberships.list(membership, query);
  }

  @Patch('tenants/:tenantId/members/:memberId')
  @RequireTenant('members:manage')
  changeRole(
    @CurrentMembership() membership: Membership,
    @Param('memberId') memberId: string,
    @Body(new ZodPipe(changeRoleRequestSchema)) body: ChangeRoleRequest,
  ): Promise<TenantMember> {
    return this.memberships.changeRole(membership, memberId, body.role);
  }

  @Post('tenants/:tenantId/invitations')
  @RequireTenant('members:manage')
  async invite(
    @CurrentMembership() membership: Membership,
    @Body(new ZodPipe(createInvitationRequestSchema)) body: CreateInvitationRequest,
  ): Promise<Invitation> {
    await this.rateLimiter.consume(inviteLimit, membership.userId);
    return this.invitations.create(membership, body);
  }

  /** The token is in the body, not the URL, so it stays out of the request log. */
  @Public()
  @Post('invitations/preview')
  @HttpCode(200)
  async preview(
    @Ip() ip: string,
    @Body(new ZodPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<StaffInvitationPreview> {
    await this.rateLimiter.consume(previewLimit, ip);
    return this.invitations.preview(body.token);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  async accept(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<Tenant> {
    await this.rateLimiter.consume(acceptLimit, user.id);
    return this.invitations.accept(user, body.token);
  }
}
