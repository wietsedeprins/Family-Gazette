import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BlockedChatMemberPage,
  ChatReport,
  ChatReportPage,
  ChatReportQuery,
  ChatReportReceipt,
  PageQuery,
  ReportChatMessageRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import type { ChatReportOutcome, ChatReportReason } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { isUuid } from '../common/uuid.js';
import { mediaFields, MediaService } from '../content/media.service.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { ChatEvents } from './chat-events.js';

const reportLimit = { name: 'chat-report', max: 20, windowSeconds: 60 * 60 };

const fields = {
  id: true,
  messageId: true,
  reason: true,
  note: true,
  reportedBody: true,
  createdAt: true,
  outcome: true,
  chatMessages: {
    select: {
      authorId: true,
      deletedAt: true,
      users: { select: { displayName: true } },
      mediaAssets: { select: mediaFields },
    },
  },
} satisfies Prisma.ChatReportSelect;

type ReportRow = Prisma.ChatReportGetPayload<{ select: typeof fields }>;

/** An admin does not judge, or even see, a report about their own message. */
const visibleTo = ({ familyId, userId }: FamilyAccess): Prisma.ChatReportWhereInput => ({
  chatMessages: { chatRooms: { familyId }, authorId: { not: userId } },
});

@Injectable()
export class ChatModerationService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ChatEvents) private readonly events: ChatEvents,
  ) {}

  /** Reporting the same message again changes nothing. */
  async report(
    { familyId, tenantId, userId }: FamilyAccess,
    messageId: string,
    { reason, note }: ReportChatMessageRequest,
  ): Promise<ChatReportReceipt> {
    await this.limiter.consume(reportLimit, userId);
    const message = await this.database.chatMessage.findFirst({
      where: { id: messageId, deletedAt: null, chatRooms: { familyId } },
      select: { roomId: true, authorId: true, body: true },
    });
    if (!message) throw new NotFoundException('Not found.');
    if (message.authorId === userId) {
      throw new ForbiddenException('You cannot report your own message.');
    }
    const isNew = await this.database.$transaction(async (tx) => {
      const { count } = await tx.chatReport.createMany({
        data: {
          messageId,
          reporterId: userId,
          reason,
          note: note || null,
          reportedBody: message.body,
        },
        skipDuplicates: true,
      });
      if (count === 0) return false;
      await recordAudit(tx, {
        tenantId,
        actorUserId: userId,
        action: 'chat_message.reported',
        resourceType: 'chat_message',
        resourceId: messageId,
        metadata: { reason },
      });
      return true;
    });
    if (isNew) {
      const { roomId } = message;
      await this.events.publish({ type: 'chat.message_reported', familyId, roomId, messageId });
    }
    const admins = await this.database.familyMember.count({
      where: {
        familyId,
        role: 'family_admin',
        status: 'active',
        userId: { not: message.authorId },
      },
    });
    return { reachesAdmin: admins > 0 };
  }

  async reports(
    actor: FamilyAccess,
    { status, cursor, limit }: ChatReportQuery,
    origin: string,
  ): Promise<ChatReportPage> {
    const rows = await this.database.chatReport.findMany({
      where: {
        ...visibleTo(actor),
        outcome: status === 'open' ? null : { not: null },
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
      select: fields,
    });
    const { items, nextCursor } = toPage(rows, limit, (row) => this.toReport(row, origin));
    return { items: await Promise.all(items), nextCursor };
  }

  /** Settles every open report about the same message. */
  async resolve(
    actor: FamilyAccess,
    reportId: string,
    outcome: ChatReportOutcome,
    origin: string,
  ): Promise<ChatReport> {
    const row = await this.database.$transaction(async (tx) => {
      const where = { id: reportId, ...visibleTo(actor) };
      const found = await tx.chatReport.findFirst({ where, select: { messageId: true } });
      if (!found) throw new NotFoundException('Not found.');
      const { messageId } = found;
      const { count } = await tx.chatReport.updateMany({
        where: { messageId, outcome: null },
        data: { outcome, resolvedAt: new Date(), resolvedBy: actor.userId },
      });
      if (count > 0) {
        await recordAudit(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'chat_report.resolved',
          resourceType: 'chat_message',
          resourceId: messageId,
          metadata: { outcome },
        });
      }
      return tx.chatReport.findFirstOrThrow({ where, select: fields });
    });
    return this.toReport(row, origin);
  }

  async blocked(
    { familyId }: FamilyAccess,
    { cursor, limit }: PageQuery,
  ): Promise<BlockedChatMemberPage> {
    const rows = await this.database.familyMember.findMany({
      where: {
        familyId,
        status: 'active',
        users: { chatRoomMembers: { some: { chatRooms: { familyId }, blockedAt: { not: null } } } },
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
      select: {
        id: true,
        users: {
          select: {
            displayName: true,
            chatRoomMembers: { where: { chatRooms: { familyId } }, select: { blockedAt: true } },
          },
        },
      },
    });
    return toPage(rows, limit, ({ id, users }) => ({
      memberId: id,
      displayName: users.displayName,
      blockedAt: users.chatRoomMembers[0]?.blockedAt?.toISOString() ?? '',
    }));
  }

  /** Someone who is blocked still reads along. Taking that away is removing them from the family. */
  async setBlocked(actor: FamilyAccess, memberId: string, blocked: boolean): Promise<void> {
    if (!isUuid(memberId)) throw new NotFoundException('Not found.');
    const { familyId, tenantId, userId: adminId } = actor;
    await this.database.$transaction(async (tx) => {
      const member = await tx.familyMember.findFirst({
        where: { id: memberId, familyId, status: 'active' },
        select: { userId: true, role: true },
      });
      if (!member) throw new NotFoundException('Not found.');
      if (blocked && member.role === 'family_admin') {
        throw new ConflictException('An admin cannot be blocked. Change the role first.');
      }
      const { id: roomId } = await tx.chatRoom.findUniqueOrThrow({
        where: { familyId },
        select: { id: true },
      });
      const key = { roomId, userId: member.userId };
      await tx.$queryRaw`SELECT 1 FROM chat_rooms WHERE id = ${roomId}::uuid FOR UPDATE`;
      const stored = await tx.chatRoomMember.findUnique({ where: { roomId_userId: key } });
      if (Boolean(stored?.blockedAt) === blocked) return;
      const block = blocked
        ? { blockedAt: new Date(), blockedBy: adminId }
        : { blockedAt: null, blockedBy: null };
      await tx.chatRoomMember.upsert({
        where: { roomId_userId: key },
        update: block,
        create: { ...key, ...block },
      });
      await recordAudit(tx, {
        tenantId,
        actorUserId: adminId,
        action: blocked ? 'chat_member.blocked' : 'chat_member.unblocked',
        resourceType: 'family_member',
        resourceId: memberId,
      });
    });
  }

  private async toReport(row: ReportRow, origin: string): Promise<ChatReport> {
    const { authorId, deletedAt, users, mediaAssets } = row.chatMessages;
    return {
      id: row.id,
      messageId: row.messageId,
      authorId,
      authorName: users.displayName,
      body: row.reportedBody,
      attachment: mediaAssets ? await this.media.toMedia(mediaAssets, origin) : null,
      messageDeleted: deletedAt !== null,
      reason: row.reason as ChatReportReason,
      note: row.note,
      reportedAt: row.createdAt.toISOString(),
      outcome: row.outcome as ChatReportOutcome | null,
    };
  }
}
