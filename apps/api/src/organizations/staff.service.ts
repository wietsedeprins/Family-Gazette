import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateStaffInvitationRequest,
  PageQuery,
  SentStaffInvitation,
  SetStaffSitesRequest,
  StaffInvitation,
  StaffInvitationPage,
  StaffMember,
  StaffMemberPage,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { canManageRole, managesOrganization, type SiteRole, type TenantRole } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { InvitationMailer } from '../common/invitation-mailer.js';
import { createToken, hashToken, invitationExpiry } from '../common/tokens.js';
import { isUuid } from '../common/uuid.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { forbidden, notFound, type OrganizationAccess } from './organization-access.js';
import { staffInvitationEmail } from './organization.emails.js';

const siteFields = {
  siteId: true,
  role: true,
  organizationSites: { select: { name: true } },
} as const;

interface SiteRow {
  siteId: string;
  role: string;
  organizationSites: { name: string };
}

const toSites = (rows: SiteRow[]) =>
  rows
    .map(({ siteId, role, organizationSites }) => ({
      siteId,
      siteName: organizationSites.name,
      role: role as SiteRole,
    }))
    .sort((a, b) => a.siteName.localeCompare(b.siteName, 'nl'));

const memberFields = {
  id: true,
  userId: true,
  role: true,
  users: { select: { displayName: true } },
  siteStaff: { select: siteFields },
} as const;
type MemberRow = Prisma.TenantMembershipGetPayload<{ select: typeof memberFields }>;

const toStaffMember = (row: MemberRow): StaffMember => ({
  id: row.id,
  userId: row.userId,
  displayName: row.users.displayName,
  role: row.role as TenantRole,
  sites: toSites(row.siteStaff),
});

const withSites = { invitationSites: { select: siteFields } } as const;
type InvitationRow = Prisma.InvitationGetPayload<{ include: typeof withSites }>;

const toInvitation = (row: InvitationRow): StaffInvitation => ({
  id: row.id,
  email: row.email,
  role: row.role as TenantRole,
  sites: toSites(row.invitationSites),
  expiresAt: row.expiresAt.toISOString(),
});

const open = { familyId: null, acceptedAt: null, revokedAt: null } as const;

@Injectable()
export class StaffService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(InvitationMailer) private readonly mailer: InvitationMailer,
  ) {}

  async list(
    { tenantId }: OrganizationAccess,
    { cursor, limit }: PageQuery,
  ): Promise<StaffMemberPage> {
    const rows = await this.database.tenantMembership.findMany({
      where: { tenantId, status: 'active', ...(cursor && { id: { gt: cursor } }) },
      orderBy: { id: 'asc' },
      take: limit + 1,
      select: memberFields,
    });
    return toPage(rows, limit, toStaffMember);
  }

  setSites(
    actor: OrganizationAccess,
    memberId: string,
    { sites }: SetStaffSitesRequest,
  ): Promise<StaffMember> {
    return this.database.$transaction(async (tx) => {
      const member = await this.lockMember(tx, actor, memberId);
      if (managesOrganization(member.role as TenantRole)) {
        throw new ConflictException('This role already reaches every site.');
      }
      await this.assertSites(tx, actor, sites);
      await tx.siteStaff.deleteMany({ where: { membershipId: memberId } });
      await tx.siteStaff.createMany({
        data: sites.map((site) => ({ ...site, membershipId: memberId })),
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'staff.sites_changed',
        resourceType: 'membership',
        resourceId: memberId,
        metadata: {
          from: this.describe(member.siteStaff),
          to: this.describe(sites),
        },
      });
      return toStaffMember(
        await tx.tenantMembership.findUniqueOrThrow({
          where: { id: memberId },
          select: memberFields,
        }),
      );
    });
  }

  /** The membership row stays, so a new invitation can revive it, without the earlier sites. */
  remove(actor: OrganizationAccess, memberId: string): Promise<void> {
    return this.database.$transaction(async (tx) => {
      const member = await this.lockMember(tx, actor, memberId);
      const role = member.role as TenantRole;
      if (!canManageRole(actor.role, role)) throw forbidden();
      if (role === 'owner') {
        const owners = await tx.tenantMembership.count({
          where: { tenantId: actor.tenantId, role: 'owner', status: 'active' },
        });
        if (owners === 1) throw new ConflictException('An account needs at least one owner.');
      }
      await tx.siteStaff.deleteMany({ where: { membershipId: memberId } });
      await tx.tenantMembership.update({ where: { id: memberId }, data: { status: 'revoked' } });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'staff.removed',
        resourceType: 'membership',
        resourceId: memberId,
        metadata: { role },
      });
    });
  }

  /** Every open invitation, expired ones too: those can be sent again. */
  async listInvitations(
    { tenantId }: OrganizationAccess,
    { cursor, limit }: PageQuery,
  ): Promise<StaffInvitationPage> {
    const rows = await this.database.invitation.findMany({
      where: { tenantId, ...open, ...(cursor && { id: { gt: cursor } }) },
      orderBy: { id: 'asc' },
      take: limit + 1,
      include: withSites,
    });
    return toPage(rows, limit, toInvitation);
  }

  async invite(
    actor: OrganizationAccess,
    { email: address, role, sites }: CreateStaffInvitationRequest,
  ): Promise<SentStaffInvitation> {
    if (!canManageRole(actor.role, role)) throw forbidden();
    const { tenantId, userId } = actor;
    const email = address.toLowerCase();
    const token = createToken();
    const row = await this.database.$transaction(async (tx) => {
      await this.lockTenant(tx, actor);
      await this.assertSites(tx, actor, sites);
      const member = await tx.tenantMembership.count({
        where: { tenantId, status: 'active', users: { email } },
      });
      if (member > 0) throw new ConflictException('This person already works here.');
      if ((await tx.invitation.count({ where: { tenantId, email, ...open } })) > 0) {
        throw new ConflictException('This person is already invited. Send the invitation again.');
      }
      const created = await tx.invitation.create({
        data: {
          tenantId,
          email,
          role,
          tokenHash: hashToken(token),
          expiresAt: invitationExpiry(),
          createdBy: userId,
          invitationSites: { create: sites },
        },
        include: withSites,
      });
      await this.auditInvitation(tx, actor, 'invitation.created', created);
      return created;
    });
    return { ...toInvitation(row), emailSent: await this.send(actor, row, token) };
  }

  async resend(actor: OrganizationAccess, id: string): Promise<SentStaffInvitation> {
    const token = createToken();
    const row = await this.database.$transaction(async (tx) => {
      const { role } = await this.findOpen(tx, actor, id);
      // Whoever sends it vouches for it, so has to be allowed to give this role.
      if (!canManageRole(actor.role, role as TenantRole)) throw forbidden();
      const renewed = await tx.invitation.updateMany({
        where: { id, tenantId: actor.tenantId, ...open },
        data: {
          tokenHash: hashToken(token),
          expiresAt: invitationExpiry(),
          createdBy: actor.userId,
        },
      });
      if (renewed.count === 0) throw notFound();
      const invitation = await this.findOpen(tx, actor, id);
      await this.auditInvitation(tx, actor, 'invitation.resent', invitation);
      return invitation;
    });
    return { ...toInvitation(row), emailSent: await this.send(actor, row, token) };
  }

  async revokeInvitation(actor: OrganizationAccess, id: string): Promise<void> {
    await this.database.$transaction(async (tx) => {
      const invitation = await this.findOpen(tx, actor, id);
      const revoked = await tx.invitation.updateMany({
        where: { id, tenantId: actor.tenantId, ...open },
        data: { revokedAt: new Date() },
      });
      if (revoked.count === 0) throw notFound();
      await this.auditInvitation(tx, actor, 'invitation.revoked', invitation);
    });
  }

  private async findOpen(tx: Prisma.TransactionClient, actor: OrganizationAccess, id: string) {
    const invitation =
      isUuid(id) &&
      (await tx.invitation.findFirst({
        where: { id, tenantId: actor.tenantId, ...open },
        include: withSites,
      }));
    if (!invitation) throw new NotFoundException('Not found.');
    return invitation;
  }

  /** The same lock as for role changes, so the last two owners cannot both leave at once. */
  private async lockTenant(tx: Prisma.TransactionClient, { tenantId }: OrganizationAccess) {
    await tx.$queryRaw`SELECT 1 FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
  }

  private async lockMember(tx: Prisma.TransactionClient, actor: OrganizationAccess, id: string) {
    if (!isUuid(id)) throw notFound();
    await this.lockTenant(tx, actor);
    const member = await tx.tenantMembership.findFirst({
      where: { id, tenantId: actor.tenantId, status: 'active' },
      select: memberFields,
    });
    if (!member) throw notFound();
    return member;
  }

  private async assertSites(
    tx: Prisma.TransactionClient,
    { organizationId }: OrganizationAccess,
    sites: { siteId: string }[],
  ): Promise<void> {
    const found = await tx.organizationSite.count({
      where: { id: { in: sites.map(({ siteId }) => siteId) }, organizationId, status: 'active' },
    });
    if (found !== sites.length) throw new BadRequestException('Invalid value for: sites');
  }

  private describe(sites: { siteId: string; role: string }[]): string {
    return sites
      .map(({ siteId, role }) => `${siteId}:${role}`)
      .sort()
      .join(',');
  }

  private async send(
    actor: OrganizationAccess,
    row: InvitationRow,
    token: string,
  ): Promise<boolean> {
    const [organization, inviter] = await Promise.all([
      this.database.organization.findUniqueOrThrow({ where: { id: actor.organizationId } }),
      this.database.user.findUniqueOrThrow({ where: { id: actor.userId } }),
    ]);
    return this.mailer.send(
      row.id,
      staffInvitationEmail({
        to: row.email,
        inviterName: inviter.displayName,
        organizationName: organization.legalName,
        siteNames: toSites(row.invitationSites).map(({ siteName }) => siteName),
        link: this.mailer.link('uitnodiging/team', token),
      }),
    );
  }

  private auditInvitation(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: OrganizationAccess,
    action: 'invitation.created' | 'invitation.resent' | 'invitation.revoked',
    { id, role, invitationSites }: InvitationRow,
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'invitation',
      resourceId: id,
      metadata: { role, sites: this.describe(invitationSites) },
    });
  }
}
