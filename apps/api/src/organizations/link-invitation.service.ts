import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AcceptLinkInvitationRequest,
  CreateLinkInvitationRequest,
  LinkedResident,
  LinkInvitation,
  LinkInvitationPage,
  LinkInvitationPreview,
  PageQuery,
  SentLinkInvitation,
  User,
} from '@fgos/contracts';
import { isUniqueViolation, type Prisma, type PrismaClient } from '@fgos/database';
import {
  hasFamilyPermission,
  hasSitePermission,
  linkConsentVersion,
  type LinkScope,
} from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { InvitationMailer } from '../common/invitation-mailer.js';
import { createToken, hashToken, invitationExpiry } from '../common/tokens.js';
import { isUuid } from '../common/uuid.js';
import { assertOpen, FamilyMemberService } from '../families/family-member.service.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { auditLink, lockResident } from './family-link.js';
import { FamilyLinkService } from './family-link.service.js';
import {
  forbidden,
  notFound,
  OrganizationAccessService,
  type ResidentAccess,
} from './organization-access.js';
import { linkInvitationEmail } from './organization.emails.js';

/** One answer for every token that does not work, so a token reveals nothing. */
const invalid = () => new NotFoundException('This invitation is not valid.');

const open = { acceptedAt: null, declinedAt: null, revokedAt: null } as const;

interface InvitationRow {
  id: string;
  email: string;
  relationshipLabel: string;
  accessScope: string;
  declinedAt: Date | null;
  expiresAt: Date;
}

const toInvitation = (row: InvitationRow): LinkInvitation => ({
  id: row.id,
  email: row.email,
  relationshipLabel: row.relationshipLabel,
  accessScope: row.accessScope as LinkScope,
  status: row.declinedAt ? 'declined' : 'open',
  expiresAt: row.expiresAt.toISOString(),
});

/**
 * The organization cannot look up families. It writes to an address, and a family admin behind that
 * address decides which family is linked and what the organization may do with its gazette.
 */
@Injectable()
export class LinkInvitationService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(InvitationMailer) private readonly mailer: InvitationMailer,
    @Inject(OrganizationAccessService) private readonly access: OrganizationAccessService,
    @Inject(FamilyMemberService) private readonly families: FamilyMemberService,
    @Inject(FamilyLinkService) private readonly links: FamilyLinkService,
  ) {}

  /** Open invitations, expired ones included, and declined ones until someone clears them. */
  async list(
    { residentId: recipientId }: ResidentAccess,
    { cursor, limit }: PageQuery,
  ): Promise<LinkInvitationPage> {
    const rows = await this.database.residentLinkInvitation.findMany({
      where: {
        recipientId,
        acceptedAt: null,
        revokedAt: null,
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    return toPage(rows, limit, toInvitation);
  }

  async create(
    actor: ResidentAccess,
    { email, relationshipLabel, accessScope }: CreateLinkInvitationRequest,
  ): Promise<SentLinkInvitation> {
    const token = createToken();
    const row = await this.database
      .$transaction(async (tx) => {
        await this.lockOpenResident(tx, actor);
        const created = await tx.residentLinkInvitation.create({
          data: {
            recipientId: actor.residentId,
            email: email.toLowerCase(),
            relationshipLabel,
            accessScope,
            tokenHash: hashToken(token),
            expiresAt: invitationExpiry(),
            createdBy: actor.userId,
          },
        });
        await this.audit(tx, actor, 'resident_link.invited', created);
        return created;
      })
      .catch((error: unknown) => {
        if (!isUniqueViolation(error)) throw error;
        throw new ConflictException('This address is already invited. Send the invitation again.');
      });
    return { ...toInvitation(row), emailSent: await this.send(actor, row, token) };
  }

  /** Gives the invitation a new link and a new week. The link in the earlier e-mail stops working. */
  async resend(actor: ResidentAccess, id: string): Promise<SentLinkInvitation> {
    const token = createToken();
    const row = await this.database.$transaction(async (tx) => {
      await this.lockOpenResident(tx, actor);
      const renewed = await tx.residentLinkInvitation.updateMany({
        where: this.own(actor, id, open),
        data: {
          tokenHash: hashToken(token),
          expiresAt: invitationExpiry(),
          // Whoever sends it vouches for it from now on.
          createdBy: actor.userId,
        },
      });
      if (renewed.count === 0) throw notFound();
      const invitation = await tx.residentLinkInvitation.findUniqueOrThrow({ where: { id } });
      await this.audit(tx, actor, 'resident_link.invitation_resent', invitation);
      return invitation;
    });
    return { ...toInvitation(row), emailSent: await this.send(actor, row, token) };
  }

  async revoke(actor: ResidentAccess, id: string): Promise<void> {
    await this.database.$transaction(async (tx) => {
      const revoked = await tx.residentLinkInvitation.updateMany({
        where: this.own(actor, id, { acceptedAt: null, revokedAt: null }),
        data: { revokedAt: new Date() },
      });
      if (revoked.count === 0) throw notFound();
      const invitation = await tx.residentLinkInvitation.findUniqueOrThrow({ where: { id } });
      await this.audit(tx, actor, 'resident_link.invitation_revoked', invitation);
    });
  }

  async preview(token: string): Promise<LinkInvitationPreview> {
    const { recipients, users, ...invitation } = await this.findValid(token);
    return {
      organizationName: recipients.organizations?.legalName ?? '',
      siteName: recipients.organizationSites?.name ?? '',
      residentName: recipients.displayName,
      inviterName: users.displayName,
      relationshipLabel: invitation.relationshipLabel,
      accessScope: invitation.accessScope as LinkScope,
      email: invitation.email,
    };
  }

  /** Records who agreed, when, to which wording and whether the organization may print. */
  async accept(
    user: User,
    { token, familyId, organizationMayPrint }: AcceptLinkInvitationRequest,
  ): Promise<LinkedResident> {
    const invitation = await this.findValid(token);
    if (invitation.email !== user.email.toLowerCase()) throw invalid();
    const family = await this.families.findAccess(user.id, { familyId });
    if (!family) throw notFound();
    if (!hasFamilyPermission(family.role, 'recipients:manage')) throw forbidden();
    assertOpen(family);
    const { id, recipientId, relationshipLabel, accessScope, recipients } = invitation;
    await this.database
      .$transaction(async (tx) => {
        const now = new Date();
        // Archiving the resident waits for this lock, or is seen by the claim below.
        await tx.$queryRaw`SELECT 1 FROM recipients WHERE id = ${recipientId}::uuid FOR UPDATE`;
        const claimed = await tx.residentLinkInvitation.updateMany({
          where: this.valid(token, now),
          data: { acceptedAt: now },
        });
        if (claimed.count === 0) throw invalid();
        const link = await tx.residentFamilyLink.create({
          data: {
            recipientId,
            familyId,
            relationshipLabel,
            accessScope,
            organizationMayPrint,
            consentedBy: user.id,
            consentedAt: now,
            consentVersion: linkConsentVersion,
            updatedAt: now,
          },
        });
        // The link only ever went to this address, so opening it proves the address.
        await tx.user.updateMany({
          where: { id: user.id, emailVerifiedAt: null },
          data: { emailVerifiedAt: now },
        });
        await auditLink(tx, {
          linkId: link.id,
          organizationTenantId: recipients.tenantId,
          familyId,
          actorUserId: user.id,
          action: 'resident_link.consented',
          metadata: {
            invitationId: id,
            accessScope,
            organizationMayPrint: String(organizationMayPrint),
            consentVersion: linkConsentVersion,
          },
        });
      })
      .catch((error: unknown) => {
        if (!isUniqueViolation(error)) throw error;
        throw new ConflictException('This family is already linked to this resident.');
      });
    return this.links.getForFamily(family, recipientId);
  }

  /** Needs no account: saying no should be as easy as possible. */
  async decline(token: string): Promise<void> {
    const { id, recipients, accessScope } = await this.findValid(token);
    await this.database.$transaction(async (tx) => {
      const now = new Date();
      const declined = await tx.residentLinkInvitation.updateMany({
        where: this.valid(token, now),
        data: { declinedAt: now },
      });
      if (declined.count === 0) throw invalid();
      await recordAudit(tx, {
        tenantId: recipients.tenantId,
        action: 'resident_link.declined',
        resourceType: 'resident_link_invitation',
        resourceId: id,
        metadata: { accessScope },
      });
    });
  }

  private valid(token: string, now: Date) {
    return {
      tokenHash: hashToken(token),
      ...open,
      expiresAt: { gt: now },
      recipients: { status: { not: 'archived' } },
    };
  }

  /** An invitation is worth no more than the inviter's rights at the moment it is used. */
  private async findValid(token: string) {
    const invitation = await this.database.residentLinkInvitation.findFirst({
      where: this.valid(token, new Date()),
      include: {
        users: { select: { displayName: true, status: true } },
        recipients: {
          select: {
            tenantId: true,
            displayName: true,
            organizations: { select: { legalName: true } },
            organizationSites: { select: { name: true } },
          },
        },
      },
    });
    if (!invitation || invitation.users.status !== 'active') throw invalid();
    const { createdBy, recipientId } = invitation;
    const inviter = await this.access.forResident(createdBy, recipientId);
    if (!inviter || !hasSitePermission(inviter.siteRole, 'residents:manage')) throw invalid();
    return invitation;
  }

  private own(
    { residentId: recipientId }: ResidentAccess,
    id: string,
    state: Prisma.ResidentLinkInvitationWhereInput,
  ) {
    if (!isUuid(id)) throw notFound();
    return { id, recipientId, ...state };
  }

  private async lockOpenResident(tx: Prisma.TransactionClient, actor: ResidentAccess) {
    const { status } = await lockResident(tx, actor);
    if (status === 'archived') throw new ConflictException('This resident is archived.');
  }

  private async send(actor: ResidentAccess, row: InvitationRow, token: string): Promise<boolean> {
    const [resident, inviter] = await Promise.all([
      this.database.recipient.findUniqueOrThrow({
        where: { id: actor.residentId },
        select: { displayName: true, organizations: { select: { legalName: true } } },
      }),
      this.database.user.findUniqueOrThrow({ where: { id: actor.userId } }),
    ]);
    return this.mailer.send(
      row.id,
      linkInvitationEmail({
        to: row.email,
        inviterName: inviter.displayName,
        organizationName: resident.organizations?.legalName ?? '',
        residentName: resident.displayName,
        link: this.mailer.link('uitnodiging/bewoner', token),
      }),
    );
  }

  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId, residentId }: ResidentAccess,
    action:
      | 'resident_link.invited'
      | 'resident_link.invitation_resent'
      | 'resident_link.invitation_revoked',
    { id, accessScope }: InvitationRow,
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'resident_link_invitation',
      resourceId: id,
      metadata: { residentId, accessScope },
    });
  }
}
