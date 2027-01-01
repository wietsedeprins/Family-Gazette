import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type {
  CreateFamilyInvitationRequest,
  Family,
  FamilyInvitation,
  FamilyInvitationPage,
  InvitationPreview,
  PageQuery,
  SentFamilyInvitation,
  User,
} from '@fgos/contracts';
import { isUniqueViolation, type Prisma, type PrismaClient } from '@fgos/database';
import { type FamilyRole, hasFamilyPermission } from '@fgos/domain';
import type { EmailProvider } from '@fgos/integrations';
import { recordAudit } from '../common/audit.js';
import { createToken, hashToken, invitationExpiry } from '../common/tokens.js';
import { isUuid } from '../common/uuid.js';
import { DATABASE, EMAIL, ENV } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { invitationEmail } from './family-invitation.email.js';
import { assertOpen, type FamilyAccess, FamilyMemberService } from './family-member.service.js';
import { FamilyService } from './family.service.js';

/** One answer for unknown, expired, used, revoked and misaddressed, so a token reveals nothing. */
const invalid = () => new NotFoundException('This invitation is not valid.');

const open = { acceptedAt: null, revokedAt: null } as const;

interface InvitationRow {
  id: string;
  email: string;
  role: string;
  expiresAt: Date;
}

const toInvitation = ({ id, email, role, expiresAt }: InvitationRow): FamilyInvitation => ({
  id,
  email,
  role: role as FamilyRole,
  expiresAt: expiresAt.toISOString(),
});

@Injectable()
export class FamilyInvitationService {
  private readonly logger = new Logger(FamilyInvitationService.name);

  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(EMAIL) private readonly email: EmailProvider,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'APP_URL'>,
    @Inject(FamilyMemberService) private readonly members: FamilyMemberService,
    @Inject(FamilyService) private readonly families: FamilyService,
  ) {}

  /** Every open invitation, expired ones too: those can be sent again. */
  async list({ familyId }: FamilyAccess, query: PageQuery): Promise<FamilyInvitationPage> {
    const rows = await this.database.invitation.findMany({
      where: { familyId, ...open, ...(query.cursor && { id: { gt: query.cursor } }) },
      orderBy: { id: 'asc' },
      take: query.limit + 1,
    });
    return toPage(rows, query.limit, toInvitation);
  }

  async create(
    actor: FamilyAccess,
    request: CreateFamilyInvitationRequest,
  ): Promise<SentFamilyInvitation> {
    assertOpen(actor);
    const email = request.email.toLowerCase();
    const token = createToken();
    const { familyId, tenantId, userId } = actor;
    const member = await this.database.familyMember.count({
      where: { familyId, status: 'active', users: { email } },
    });
    if (member > 0) throw new ConflictException('This person is already in the family.');
    const row = await this.database
      .$transaction(async (tx) => {
        const created = await tx.invitation.create({
          data: {
            tenantId,
            familyId,
            email,
            role: request.role,
            tokenHash: hashToken(token),
            expiresAt: invitationExpiry(),
            createdBy: userId,
          },
        });
        await this.audit(tx, actor, 'invitation.created', created);
        return created;
      })
      .catch((error: unknown) => {
        if (!isUniqueViolation(error)) throw error;
        throw new ConflictException('This person is already invited. Send the invitation again.');
      });
    return { ...toInvitation(row), emailSent: await this.send(actor, row, token) };
  }

  /** Gives the invitation a new link and a new week. The link in the earlier e-mail stops working. */
  async resend(actor: FamilyAccess, id: string): Promise<SentFamilyInvitation> {
    assertOpen(actor);
    const token = createToken();
    const row = await this.database.$transaction(async (tx) => {
      const where = this.ownOpen(actor, id);
      const data = {
        tokenHash: hashToken(token),
        expiresAt: invitationExpiry(),
        // Whoever sends it vouches for it from now on.
        createdBy: actor.userId,
      };
      const renewed = await tx.invitation.updateMany({ where, data });
      if (renewed.count === 0) throw new NotFoundException('Not found.');
      const invitation = await tx.invitation.findUniqueOrThrow({ where: { id } });
      await this.audit(tx, actor, 'invitation.resent', invitation);
      return invitation;
    });
    return { ...toInvitation(row), emailSent: await this.send(actor, row, token) };
  }

  async revoke(actor: FamilyAccess, id: string): Promise<void> {
    await this.database.$transaction(async (tx) => {
      const where = this.ownOpen(actor, id);
      const revoked = await tx.invitation.updateMany({ where, data: { revokedAt: new Date() } });
      if (revoked.count === 0) throw new NotFoundException('Not found.');
      const invitation = await tx.invitation.findUniqueOrThrow({ where: { id } });
      await this.audit(tx, actor, 'invitation.revoked', invitation);
    });
  }

  async preview(token: string): Promise<InvitationPreview> {
    const { email, role, families, users } = await this.findValid(token);
    return { familyName: families.name, inviterName: users.displayName, email, role };
  }

  async accept(user: User, token: string): Promise<Family> {
    const { id, familyId, tenantId, role, email } = await this.findValid(token);
    if (email !== user.email.toLowerCase()) throw invalid();
    await this.database.$transaction(async (tx) => {
      const now = new Date();
      // Checked and claimed in one statement: of two attempts at once, one succeeds.
      const claimed = await tx.invitation.updateMany({
        where: { id, tokenHash: hashToken(token), ...open, expiresAt: { gt: now } },
        data: { acceptedAt: now },
      });
      if (claimed.count === 0) throw invalid();
      const key = { familyId_userId: { familyId, userId: user.id } };
      const existing = await tx.familyMember.findUnique({ where: key });
      if (existing?.status === 'active') {
        throw new ConflictException('You already belong to this family.');
      }
      await tx.familyMember.upsert({
        where: key,
        create: { familyId, userId: user.id, role, joinedAt: now },
        update: { role, status: 'active', joinedAt: now },
      });
      // The link only ever went to this address, so opening it proves the address.
      await tx.user.updateMany({
        where: { id: user.id, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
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
    const access = await this.members.findAccess(user.id, { familyId });
    if (!access) throw invalid();
    return this.families.get(access);
  }

  /** An invitation is worth no more than the inviter's role at the moment it is used. */
  private async findValid(token: string) {
    const invitation = await this.database.invitation.findFirst({
      where: {
        tokenHash: hashToken(token),
        ...open,
        expiresAt: { gt: new Date() },
        families: { status: { not: 'archived' } },
      },
      include: {
        families: { select: { name: true } },
        users: { select: { displayName: true, status: true } },
      },
    });
    const { familyId, families } = invitation ?? {};
    if (!invitation || !familyId || !families || invitation.users.status !== 'active') {
      throw invalid();
    }
    const inviter = await this.members.findAccess(invitation.createdBy, { familyId });
    if (!inviter || !hasFamilyPermission(inviter.role, 'members:manage')) throw invalid();
    return { ...invitation, familyId, families, role: invitation.role as FamilyRole };
  }

  private ownOpen({ familyId }: FamilyAccess, id: string) {
    if (!isUuid(id)) throw new NotFoundException('Not found.');
    return { id, familyId, ...open };
  }

  /** Runs after the commit: a slow mail server must not hold a transaction open. */
  private async send(actor: FamilyAccess, row: InvitationRow, token: string): Promise<boolean> {
    const [family, inviter] = await Promise.all([
      this.database.family.findUniqueOrThrow({ where: { id: actor.familyId } }),
      this.database.user.findUniqueOrThrow({ where: { id: actor.userId } }),
    ]);
    try {
      await this.email.send(
        invitationEmail({
          to: row.email,
          inviterName: inviter.displayName,
          familyName: family.name,
          role: row.role as FamilyRole,
          link: `${this.env.APP_URL.replace(/\/$/, '')}/uitnodiging/${token}`,
        }),
      );
      return true;
    } catch (error) {
      // The mail server's own words can repeat the address, so only the kind of error is logged.
      const name = error instanceof Error ? error.name : 'UnknownError';
      this.logger.warn(`Invitation ${row.id} was not e-mailed (${name})`);
      return false;
    }
  }

  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: FamilyAccess,
    action: 'invitation.created' | 'invitation.resent' | 'invitation.revoked',
    { id, role }: InvitationRow,
  ): Promise<void> {
    const metadata = { role };
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'invitation',
      resourceId: id,
      metadata,
    });
  }
}
