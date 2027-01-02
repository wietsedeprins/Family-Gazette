import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { FamilyMember, FamilyMemberPage, PageQuery } from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { type FamilyRole, type FamilyStatus, hasFamilyPermission } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { isUuid } from '../common/uuid.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';

/** Who asks, and for which family. Both ids come from the membership row, not from the request. */
export interface FamilyAccess {
  userId: string;
  familyId: string;
  tenantId: string;
  role: FamilyRole;
  status: FamilyStatus;
}

/** The route parameters that lead to a family. */
export type FamilyTarget =
  | 'familyId'
  | 'recipientId'
  | 'messageId'
  | 'birthdayId'
  | 'translationId'
  | 'layoutSuggestionId'
  | 'editionId'
  | 'printOrderId'
  | 'mediaId'
  | 'roomId'
  | 'chatMessageId'
  | 'chatReportId';

const familyWith: Record<FamilyTarget, (id: string) => Prisma.FamilyWhereInput> = {
  recipientId: (id) => ({ recipients: { some: { id } } }),
  messageId: (id) => ({ messages: { some: { id } } }),
  birthdayId: (id) => ({ birthdays: { some: { id } } }),
  translationId: (id) => ({ messages: { some: { messageTranslations: { some: { id } } } } }),
  layoutSuggestionId: (id) => ({ layoutRuns: { some: { suggestions: { some: { id } } } } }),
  editionId: (id) => ({ editions: { some: { id } } }),
  printOrderId: (id) => ({ editions: { some: { printOrders: { some: { id } } } } }),
  mediaId: (id) => ({ mediaAssets: { some: { id } } }),
  roomId: (id) => ({ chatRoom: { id } }),
  chatMessageId: (id) => ({ chatRoom: { chatMessages: { some: { id } } } }),
  chatReportId: (id) => ({
    chatRoom: { chatMessages: { some: { chatReports: { some: { id } } } } },
  }),
  familyId: (id) => ({ id }),
};
const targets = Object.keys(familyWith) as FamilyTarget[];

const memberFields = {
  id: true,
  userId: true,
  role: true,
  users: { select: { displayName: true } },
} as const;

type MemberRow = Prisma.FamilyMemberGetPayload<{ select: typeof memberFields }>;

const toMember = ({ id, userId, role, users }: MemberRow): FamilyMember => ({
  id,
  userId,
  displayName: users.displayName,
  role: role as FamilyRole,
});

/** An archived family can be read and reopened, and nothing else. */
export function assertOpen({ status }: FamilyAccess): void {
  if (status === 'archived') throw new ConflictException('This family is archived.');
}

/** Makes changes to one family's members and invitations wait for each other. */
export async function lockFamily(tx: Prisma.TransactionClient, familyId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM families WHERE id = ${familyId}::uuid FOR UPDATE`;
}

@Injectable()
export class FamilyMemberService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async findAccess(
    userId: string,
    params: Partial<Record<FamilyTarget, string>>,
  ): Promise<FamilyAccess | undefined> {
    const target = targets.find((name) => params[name] !== undefined);
    const id = (target && params[target]) ?? '';
    if (!target || !isUuid(id)) return undefined;
    const row = await this.database.familyMember.findFirst({
      where: {
        userId,
        status: 'active',
        families: {
          tenants: { status: 'active' },
          ...familyWith[target](id),
        },
      },
      select: {
        familyId: true,
        role: true,
        families: { select: { tenantId: true, status: true } },
      },
    });
    // The database's check constraints guarantee these two unions.
    return row
      ? {
          userId,
          familyId: row.familyId,
          tenantId: row.families.tenantId,
          role: row.role as FamilyRole,
          status: row.families.status as FamilyStatus,
        }
      : undefined;
  }

  async list({ familyId }: FamilyAccess, query: PageQuery): Promise<FamilyMemberPage> {
    const rows = await this.database.familyMember.findMany({
      where: { familyId, status: 'active', ...(query.cursor && { id: { gt: query.cursor } }) },
      orderBy: { id: 'asc' },
      take: query.limit + 1,
      select: memberFields,
    });
    return toPage(rows, query.limit, toMember);
  }

  changeRole(actor: FamilyAccess, memberId: string, role: FamilyRole): Promise<FamilyMember> {
    assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      const previous = await this.findForChange(tx, actor, memberId);
      if (role !== 'family_admin') await this.assertNotLastAdmin(tx, actor, previous);
      const updated = await tx.familyMember.update({
        where: { id: memberId },
        data: { role },
        select: memberFields,
      });
      if (previous.role !== role) {
        await recordAudit(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'family_member.role_changed',
          resourceType: 'family_member',
          resourceId: memberId,
          metadata: { from: previous.role, to: role },
        });
      }
      return toMember(updated);
    });
  }

  /** An admin can remove anyone; everybody can leave. */
  remove(actor: FamilyAccess, memberId: string): Promise<void> {
    return this.database.$transaction(async (tx) => {
      const member = await this.findForChange(tx, actor, memberId);
      const leaving = member.userId === actor.userId;
      if (!leaving && !hasFamilyPermission(actor.role, 'members:manage')) {
        throw new ForbiddenException('Your role does not allow this.');
      }
      await this.assertNotLastAdmin(tx, actor, member);
      // The row stays: it says who wrote along earlier, and a new invitation revives it.
      await tx.familyMember.update({ where: { id: memberId }, data: { status: 'removed' } });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'family_member.removed',
        resourceType: 'family_member',
        resourceId: memberId,
        metadata: { role: member.role, by: leaving ? 'self' : 'admin' },
      });
    });
  }

  private async findForChange(tx: Prisma.TransactionClient, actor: FamilyAccess, id: string) {
    if (!isUuid(id)) throw new NotFoundException('Not found.');
    await lockFamily(tx, actor.familyId);
    const member = await tx.familyMember.findFirst({
      where: { id, familyId: actor.familyId, status: 'active' },
      select: { userId: true, role: true },
    });
    if (!member) throw new NotFoundException('Not found.');
    return member;
  }

  /** Runs under the family lock, so the last two admins cannot both step down at once. */
  private async assertNotLastAdmin(
    tx: Prisma.TransactionClient,
    { familyId }: FamilyAccess,
    member: { role: string },
  ): Promise<void> {
    if (member.role !== 'family_admin') return;
    const admins = await tx.familyMember.count({
      where: { familyId, role: 'family_admin', status: 'active' },
    });
    if (admins === 1) throw new ConflictException('A family needs at least one admin.');
  }
}
