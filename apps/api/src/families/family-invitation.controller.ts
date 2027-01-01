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
  type CreateFamilyInvitationRequest,
  createFamilyInvitationRequestSchema,
  type Family,
  type FamilyInvitationPage,
  type InvitationPreview,
  type PageQuery,
  pageQuerySchema,
  type SentFamilyInvitation,
} from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity, Public } from '../identity/auth.guard.js';
import { CurrentFamily, RequireFamily } from './family.guard.js';
import { FamilyInvitationService } from './family-invitation.service.js';
import type { FamilyAccess } from './family-member.service.js';

const limits = {
  // Every invitation is an e-mail to someone who did not ask for it.
  send: { name: 'family-invite', max: 50, windowSeconds: 3_600 },
  resend: { name: 'family-invite-resend', max: 5, windowSeconds: 86_400 },
  preview: { name: 'family-invite-preview', max: 60, windowSeconds: 900 },
  accept: { name: 'family-invite-accept', max: 20, windowSeconds: 900 },
};

@Controller()
export class FamilyInvitationController {
  constructor(
    @Inject(FamilyInvitationService) private readonly invitations: FamilyInvitationService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
  ) {}

  @Get('families/:familyId/invitations')
  @RequireFamily('members:manage')
  list(
    @CurrentFamily() family: FamilyAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<FamilyInvitationPage> {
    return this.invitations.list(family, query);
  }

  @Post('families/:familyId/invitations')
  @RequireFamily('members:manage')
  async invite(
    @CurrentFamily() family: FamilyAccess,
    @Body(new ZodPipe(createFamilyInvitationRequestSchema)) body: CreateFamilyInvitationRequest,
  ): Promise<SentFamilyInvitation> {
    await this.rateLimiter.consume(limits.send, family.userId);
    return this.invitations.create(family, body);
  }

  @Post('families/:familyId/invitations/:invitationId/resend')
  @HttpCode(200)
  @RequireFamily('members:manage')
  async resend(
    @CurrentFamily() family: FamilyAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<SentFamilyInvitation> {
    await this.rateLimiter.consume(limits.send, family.userId);
    await this.rateLimiter.consume(limits.resend, `${family.familyId} ${invitationId}`);
    return this.invitations.resend(family, invitationId);
  }

  @Delete('families/:familyId/invitations/:invitationId')
  @HttpCode(204)
  @RequireFamily('members:manage')
  revoke(
    @CurrentFamily() family: FamilyAccess,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    return this.invitations.revoke(family, invitationId);
  }

  /** The token is in the body, not the URL, so it stays out of the request log. */
  @Public()
  @Post('family-invitations/preview')
  @HttpCode(200)
  async preview(
    @Ip() ip: string,
    @Body(new ZodPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<InvitationPreview> {
    await this.rateLimiter.consume(limits.preview, ip);
    return this.invitations.preview(body.token);
  }

  @Post('family-invitations/accept')
  @HttpCode(200)
  async accept(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<Family> {
    await this.rateLimiter.consume(limits.accept, user.id);
    return this.invitations.accept(user, body.token);
  }
}
