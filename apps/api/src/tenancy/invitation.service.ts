import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CreateInvitationRequest,
  Invitation,
  StaffInvitationPreview,
  Tenant,
  User,
} from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import { canManageRole, type TenantRole } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { createToken, hashToken, invitationExpiry } from '../common/tokens.js';
import { DATABASE } from '../infrastructure.js';
import { assertAssignable, type Membership, MembershipService } from './membership.service.js';
import { TenantService } from './tenant.service.js';

/** One answer for unknown, expired, used and misaddressed, so a token reveals nothing. */
const invalid = () => new NotFoundException('This invitation is not valid.');

const open = { acceptedAt: null, revokedAt: null } as const;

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

  async preview(token: string): Promise<StaffInvitationPreview> {
    const { email, role, tenants, users, invitationSites } = await this.findValid(token);
    return {
      organizationName: tenants.name,
      inviterName: users.displayName,
      email,
      role: role as TenantRole,
      siteNames: invitationSites.map(({ organizationSites }) => organizationSites.name),
    };
  }

  async accept(user: User, token: string): Promise<Tenant> {
    const invitation = await this.findValid(token);
    if (invitation.email !== user.email.toLowerCase()) throw invalid();
    const { id, tenantId, role } = invitation;

    await this.database.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: { id, tokenHash: hashToken(token), ...open, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count === 0) throw invalid();

      const key = { tenantId_userId: { tenantId, userId: user.id } };
      const existing = await tx.tenantMembership.findUnique({ where: key });
      if (existing?.status === 'active') {
        throw new ConflictException('You already belong to this account.');
      }
      const { id: membershipId } = await tx.tenantMembership.upsert({
        where: key,
        create: { tenantId, userId: user.id, role },
        update: { role, status: 'active' },
      });
      const sites = await tx.invitationSite.findMany({
        where: { invitationId: id, organizationSites: { status: 'active' } },
      });
      await tx.siteStaff.createMany({
        data: sites.map(({ siteId, role }) => ({ siteId, membershipId, role })),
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

  /** An invitation is worth no more than the inviter's role at the moment it is used. */
  private async findValid(token: string) {
    const invitation = await this.database.invitation.findFirst({
      // Family invitations have roles of their own, and a route of their own.
      where: {
        tokenHash: hashToken(token),
        familyId: null,
        ...open,
        expiresAt: { gt: new Date() },
      },
      include: {
        tenants: { select: { name: true } },
        users: { select: { displayName: true, status: true } },
        invitationSites: {
          where: { organizationSites: { status: 'active' } },
          select: { organizationSites: { select: { name: true } } },
        },
      },
    });
    if (!invitation || invitation.users.status !== 'active') throw invalid();
    const inviter = await this.memberships.find(invitation.createdBy, invitation.tenantId);
    if (!inviter || !canManageRole(inviter.role, invitation.role as TenantRole)) throw invalid();
    return invitation;
  }
}
