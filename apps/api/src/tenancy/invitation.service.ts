import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateInvitationRequest, Invitation, Tenant, User } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import { canManageRole, type TenantRole } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { createToken, hashToken, invitationExpiry } from '../common/tokens.js';
import { DATABASE } from '../infrastructure.js';
import { assertAssignable, type Membership, MembershipService } from './membership.service.js';
import { TenantService } from './tenant.service.js';

/** One answer for unknown, expired, used and misaddressed, so a token reveals nothing. */
const invalid = () => new NotFoundException('This invitation is not valid.');

@Injectable()
export class InvitationService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(MembershipService) private readonly memberships: MembershipService,
    @Inject(TenantService) private readonly tenants: TenantService,
  ) {}

  async create(actor: Membership, { email, role }: CreateInvitationRequest): Promise<Invitation> {
    assertAssignable(actor, role);
    const token = createToken();
    const expiresAt = invitationExpiry();
    return this.database.$transaction(async (tx) => {
      const { id } = await tx.invitation.create({
        data: {
          tenantId: actor.tenantId,
          email: email.toLowerCase(),
          role,
          tokenHash: hashToken(token),
          expiresAt,
          createdBy: actor.userId,
        },
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'invitation.created',
        resourceType: 'invitation',
        resourceId: id,
        metadata: { role },
      });
      return { id, token, expiresAt: expiresAt.toISOString() };
    });
  }

  async accept(user: User, token: string): Promise<Tenant> {
    const invitation = await this.database.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    // Family invitations have roles of their own, and a route of their own.
    if (!invitation || invitation.familyId || invitation.email !== user.email.toLowerCase()) {
      throw invalid();
    }
    const { id, tenantId, role, createdBy } = invitation;

    // An invitation is worth no more than the inviter's role at the moment it is used.
    const inviter = await this.memberships.find(createdBy, tenantId);
    if (!inviter || !canManageRole(inviter.role, role as TenantRole)) throw invalid();

    await this.database.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: { id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count === 0) throw invalid();

      const key = { tenantId_userId: { tenantId, userId: user.id } };
      const existing = await tx.tenantMembership.findUnique({ where: key });
      if (existing?.status === 'active') {
        throw new ConflictException('You already belong to this account.');
      }
      await tx.tenantMembership.upsert({
        where: key,
        create: { tenantId, userId: user.id, role },
        update: { role, status: 'active' },
      });
      await recordAudit(tx, {
        tenantId,
        actorUserId: user.id,
        action: 'invitation.accepted',
        resourceType: 'invitation',
        resourceId: id,
        metadata: { role },
      });
    });

    const membership = await this.memberships.find(user.id, tenantId);
    if (!membership) throw invalid();
    return this.tenants.get(membership);
  }
}
