import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Ip,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AcceptInvitationRequest,
  acceptInvitationRequestSchema,
  type AcceptLinkInvitationRequest,
  acceptLinkInvitationRequestSchema,
  type CreateLinkInvitationRequest,
  createLinkInvitationRequestSchema,
  type LinkedResident,
  type LinkInvitationPage,
  type LinkInvitationPreview,
  type PageQuery,
  pageQuerySchema,
  type SentLinkInvitation,
} from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity, Public } from '../identity/auth.guard.js';
import { LinkInvitationService } from './link-invitation.service.js';
import type { ResidentAccess } from './organization-access.js';
import { CurrentResident, RequireResident } from './organization.guard.js';

const limits = {
  // Every invitation is an e-mail to someone who did not ask for it.
  send: { name: 'link-invite', max: 50, windowSeconds: 3_600 },
  resend: { name: 'link-invite-resend', max: 5, windowSeconds: 86_400 },
  preview: { name: 'link-invite-preview', max: 60, windowSeconds: 900 },
  decline: { name: 'link-invite-decline', max: 20, windowSeconds: 900 },
  accept: { name: 'link-invite-accept', max: 20, windowSeconds: 900 },
};

@Controller()
export class LinkInvitationController {
  constructor(
    @Inject(LinkInvitationService) private readonly invitations: LinkInvitationService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  @Get('residents/:residentId/link-invitations')
  @RequireResident('residents:read')
  list(
    @CurrentResident() resident: ResidentAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<LinkInvitationPage> {
    return this.invitations.list(resident, query);
  }

  @Post('residents/:residentId/link-invitations')
  @RequireResident('residents:manage')
  async invite(
    @CurrentResident() resident: ResidentAccess,
    @Body(new ZodPipe(createLinkInvitationRequestSchema)) body: CreateLinkInvitationRequest,
  ): Promise<SentLinkInvitation> {
    await this.rateLimiter.consume(limits.send, resident.userId);
    return this.invitations.create(resident, body);
  }

  @Post('residents/:residentId/link-invitations/:invitationId/resend')
  @HttpCode(200)
  @RequireResident('residents:manage')
  async resend(
    @CurrentResident() resident: ResidentAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<SentLinkInvitation> {
    await this.rateLimiter.consume(limits.send, resident.userId);
    await this.rateLimiter.consume(limits.resend, `${resident.residentId} ${invitationId}`);
    return this.invitations.resend(resident, invitationId);
  }

  @Delete('residents/:residentId/link-invitations/:invitationId')
  @HttpCode(204)
  @RequireResident('residents:manage')
  revoke(
    @CurrentResident() resident: ResidentAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    return this.invitations.revoke(resident, invitationId);
  }

  /** The token is in the body, not the URL, so it stays out of the request log. */
  @Public()
  @Post('link-invitations/preview')
  @HttpCode(200)
  async preview(
    @Ip() ip: string,
    @Body(new ZodPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<LinkInvitationPreview> {
    await this.rateLimiter.consume(limits.preview, ip);
    return this.invitations.preview(body.token);
  }

  @Public()
  @Post('link-invitations/decline')
  @HttpCode(204)
  async decline(
    @Ip() ip: string,
    @Body(new ZodPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<void> {
    await this.rateLimiter.consume(limits.decline, ip);
    return this.invitations.decline(body.token);
  }

  @Post('link-invitations/accept')
  @HttpCode(200)
  async accept(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(acceptLinkInvitationRequestSchema)) body: AcceptLinkInvitationRequest,
  ): Promise<LinkedResident> {
    await this.rateLimiter.consume(limits.accept, user.id);
    return this.invitations.accept(user, body);
  }
}
