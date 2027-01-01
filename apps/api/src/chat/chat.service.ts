import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type ChatChanges,
  type ChatChangesQuery,
  type ChatHistory,
  type ChatHistoryQuery,
  type ChatMessage,
  type ChatRoom,
  type ChatRoomPage,
  type EditChatMessageRequest,
  maxUnreadCount,
  type SendChatMessageRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { canChat, type ChatEvent, chatMessageRights } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { mediaFields, MediaService } from '../content/media.service.js';
import { assertOpen, type FamilyAccess } from '../families/family-member.service.js';
import { DATABASE } from '../infrastructure.js';
import { ChatEvents } from './chat-events.js';

const sendLimit = { name: 'chat-send', max: 30, windowSeconds: 60 };
const editLimit = { name: 'chat-edit', max: 30, windowSeconds: 60 };

const fields = {
  id: true,
  roomId: true,
  authorId: true,
  sequence: true,
  revision: true,
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  users: { select: { displayName: true } },
  mediaAssets: { select: mediaFields },
} satisfies Prisma.ChatMessageSelect;

type MessageRow = Prisma.ChatMessageGetPayload<{ select: typeof fields }>;

/** What the person who asks may do here, and the photo addresses that they can reach. */
interface View {
  actor: FamilyAccess;
  blocked: boolean;
  origin: string;
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ChatEvents) private readonly events: ChatEvents,
  ) {}

  async rooms(actor: FamilyAccess): Promise<ChatRoomPage> {
    const { familyId } = actor;
    const rows = await this.database.chatRoom.findMany({
      where: { familyId },
      select: { id: true },
    });
    const items = await Promise.all(rows.map(({ id }) => this.room(actor, id)));
    return { items, nextCursor: null };
  }

  async history(
    actor: FamilyAccess,
    roomId: string,
    { cursor, limit }: ChatHistoryQuery,
    origin: string,
  ): Promise<ChatHistory> {
    // Before the messages: what changes in between is then asked for again, never missed.
    const { lastRevision, blocked } = await this.state(this.database, actor, roomId);
    const rows = await this.database.chatMessage.findMany({
      where: { roomId, ...(cursor !== undefined && { sequence: { lt: cursor } }) },
      orderBy: { sequence: 'desc' },
      take: limit + 1,
      select: fields,
    });
    const visible = rows.slice(0, limit);
    const last = visible.at(-1);
    return {
      items: await this.toMessages({ actor, blocked, origin }, visible),
      nextCursor: rows.length > limit && last ? String(last.sequence) : null,
      revision: lastRevision,
    };
  }

  /** What a client that polls has missed. */
  async changes(
    actor: FamilyAccess,
    roomId: string,
    { after, limit }: ChatChangesQuery,
    origin: string,
  ): Promise<ChatChanges> {
    const { lastRevision, blocked } = await this.state(this.database, actor, roomId);
    if (after >= lastRevision) return { items: [], revision: lastRevision, hasMore: false };
    const rows = await this.database.chatMessage.findMany({
      where: { roomId, revision: { gt: after } },
      orderBy: { revision: 'asc' },
      take: limit + 1,
      select: fields,
    });
    const visible = rows.slice(0, limit);
    return {
      items: await this.toMessages({ actor, blocked, origin }, visible),
      revision: visible.at(-1)?.revision ?? lastRevision,
      hasMore: rows.length > limit,
    };
  }

  async send(
    actor: FamilyAccess,
    roomId: string,
    { body, attachmentMediaId, clientMessageId }: SendChatMessageRequest,
    origin: string,
  ): Promise<ChatMessage> {
    assertOpen(actor);
    await this.limiter.consume(sendLimit, actor.userId);
    const { userId: authorId } = actor;
    const { row, isNew } = await this.database.$transaction(async (tx) => {
      // Locks the room until the end, so messages become visible in the order of their numbers.
      const revision = await this.nextRevision(tx, roomId);
      await this.assertMayWrite(tx, actor, roomId);
      const earlier =
        clientMessageId &&
        (await tx.chatMessage.findFirst({
          where: { roomId, authorId, clientMessageId },
          select: fields,
        }));
      if (earlier) return { row: earlier, isNew: false };
      if (attachmentMediaId) await this.assertUsable(tx, actor, attachmentMediaId);
      const created = await tx.chatMessage.create({
        data: {
          roomId,
          authorId,
          body,
          sequence: revision,
          revision,
          attachmentMediaId: attachmentMediaId ?? null,
          clientMessageId: clientMessageId ?? null,
          createdAt: new Date(),
        },
        select: fields,
      });
      return { row: created, isNew: true };
    });
    if (isNew) await this.announce(actor, 'chat.message_created', row);
    return this.toMessage({ actor, blocked: false, origin }, row);
  }

  async edit(
    actor: FamilyAccess,
    id: string,
    { revision, body }: EditChatMessageRequest,
    origin: string,
  ): Promise<ChatMessage> {
    assertOpen(actor);
    await this.limiter.consume(editLimit, actor.userId);
    const row = await this.database.$transaction(async (tx) => {
      const { stored, next } = await this.lock(tx, actor, id);
      await this.assertMayWrite(tx, actor, stored.roomId);
      if (stored.authorId !== actor.userId) {
        throw new ForbiddenException('Only the author can change a message.');
      }
      if (stored.revision !== revision) {
        throw new ConflictException('This was changed in the meantime.');
      }
      if (body === '' && !stored.mediaAssets) {
        throw new BadRequestException('Invalid value for: body');
      }
      return tx.chatMessage.update({
        where: { id },
        data: { body, revision: next, editedAt: new Date() },
        select: fields,
      });
    });
    await this.announce(actor, 'chat.message_edited', row);
    return this.toMessage({ actor, blocked: false, origin }, row);
  }

  /** The row stays, so that other screens learn that it is gone and a report keeps its subject. */
  async remove(actor: FamilyAccess, id: string): Promise<void> {
    assertOpen(actor);
    const row = await this.database.$transaction(async (tx) => {
      const { stored, next } = await this.lock(tx, actor, id);
      const { canDelete } = chatMessageRights(
        { ...actor, blocked: false },
        { authorId: stored.authorId, deleted: false },
      );
      if (!canDelete) throw new ForbiddenException('Your role does not allow this.');
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'chat_message.deleted',
        resourceType: 'chat_message',
        resourceId: id,
        metadata: { by: stored.authorId === actor.userId ? 'author' : 'admin' },
      });
      return tx.chatMessage.update({
        where: { id },
        data: { deletedAt: new Date(), revision: next },
        select: fields,
      });
    });
    await this.announce(actor, 'chat.message_deleted', row);
  }

  /** Only moves forward, so a phone that lags behind cannot make messages unread again. */
  async markRead(actor: FamilyAccess, roomId: string, sequence: number): Promise<ChatRoom> {
    await this.database.$executeRaw`
      INSERT INTO chat_room_members (room_id, user_id, last_read_sequence)
      SELECT id, ${actor.userId}::uuid, LEAST(${sequence}::int, last_revision)
      FROM chat_rooms WHERE id = ${roomId}::uuid
      ON CONFLICT (room_id, user_id) DO UPDATE SET last_read_sequence =
        GREATEST(chat_room_members.last_read_sequence, EXCLUDED.last_read_sequence)`;
    return this.room(actor, roomId);
  }

  private async room(actor: FamilyAccess, roomId: string): Promise<ChatRoom> {
    const { name, lastRevision, blocked, lastRead } = await this.state(
      this.database,
      actor,
      roomId,
    );
    return {
      id: roomId,
      familyId: actor.familyId,
      name,
      unreadCount: await this.unread(actor, roomId, lastRead),
      revision: lastRevision,
      canWrite: actor.status !== 'archived' && canChat({ role: actor.role, blocked }),
      blocked,
    };
  }

  private async unread(
    { userId, familyId }: FamilyAccess,
    roomId: string,
    lastRead: number | undefined,
  ): Promise<number> {
    let since: Prisma.ChatMessageWhereInput = { sequence: { gt: lastRead ?? 0 } };
    if (lastRead === undefined) {
      // Someone who never opened the chat has not missed what was said before they came.
      const member = await this.database.familyMember.findUnique({
        where: { familyId_userId: { familyId, userId } },
        select: { joinedAt: true, createdAt: true },
      });
      if (member) since = { createdAt: { gte: member.joinedAt ?? member.createdAt } };
    }
    return this.database.chatMessage.count({
      where: { roomId, authorId: { not: userId }, deletedAt: null, ...since },
      take: maxUnreadCount,
    });
  }

  private async state(
    database: Prisma.TransactionClient,
    { familyId, userId }: FamilyAccess,
    roomId: string,
  ) {
    const room = await database.chatRoom.findFirst({
      where: { id: roomId, familyId },
      select: {
        name: true,
        lastRevision: true,
        chatRoomMembers: {
          where: { userId },
          select: { lastReadSequence: true, blockedAt: true },
        },
      },
    });
    if (!room) throw new NotFoundException('Not found.');
    const [member] = room.chatRoomMembers;
    return {
      name: room.name,
      lastRevision: room.lastRevision,
      lastRead: member?.lastReadSequence ?? undefined,
      blocked: Boolean(member?.blockedAt),
    };
  }

  private async assertMayWrite(
    tx: Prisma.TransactionClient,
    actor: FamilyAccess,
    roomId: string,
  ): Promise<void> {
    const { blocked } = await this.state(tx, actor, roomId);
    if (blocked) throw new ForbiddenException('An admin stopped you from writing in this chat.');
  }

  private async assertUsable(
    tx: Prisma.TransactionClient,
    { familyId, userId }: FamilyAccess,
    mediaId: string,
  ): Promise<void> {
    // Waits for a message for the gazette that takes the same photo at this moment.
    await tx.$queryRaw`SELECT 1 FROM media_assets WHERE id = ${mediaId}::uuid FOR UPDATE`;
    const photo = await tx.mediaAsset.findFirst({
      where: {
        id: mediaId,
        familyId,
        uploadedBy: userId,
        messageMedia: null,
        chatMessage: null,
      },
      select: { processingStatus: true },
    });
    if (!photo) throw new BadRequestException('Invalid value for: attachmentMediaId');
    if (photo.processingStatus !== 'ready') throw new ConflictException('The photo is not ready.');
  }

  private async nextRevision(tx: Prisma.TransactionClient, roomId: string): Promise<number> {
    const { lastRevision } = await tx.chatRoom.update({
      where: { id: roomId },
      data: { lastRevision: { increment: 1 } },
      select: { lastRevision: true },
    });
    return lastRevision;
  }

  /** Reads a message after locking its room, together with the number of the coming change. */
  private async lock(tx: Prisma.TransactionClient, { familyId }: FamilyAccess, id: string) {
    const where = { id, deletedAt: null, chatRooms: { familyId } };
    const found = await tx.chatMessage.findFirst({ where, select: { roomId: true } });
    if (!found) throw new NotFoundException('Not found.');
    const next = await this.nextRevision(tx, found.roomId);
    const stored = await tx.chatMessage.findFirst({ where, select: fields });
    if (!stored) throw new NotFoundException('Not found.');
    return { stored, next };
  }

  private announce(
    { familyId }: FamilyAccess,
    type: Exclude<ChatEvent['type'], 'chat.message_reported'>,
    { id: messageId, roomId, authorId, revision }: MessageRow,
  ): Promise<void> {
    return this.events.publish({ type, familyId, roomId, messageId, authorId, revision });
  }

  private toMessages(view: View, rows: MessageRow[]): Promise<ChatMessage[]> {
    return Promise.all(rows.map((row) => this.toMessage(view, row)));
  }

  private async toMessage(
    { actor, blocked, origin }: View,
    { users, mediaAssets, deletedAt, createdAt, editedAt, body, ...row }: MessageRow,
  ): Promise<ChatMessage> {
    const deleted = deletedAt !== null;
    const rights = chatMessageRights({ ...actor, blocked }, { authorId: row.authorId, deleted });
    const open = actor.status !== 'archived';
    return {
      ...row,
      authorName: users.displayName,
      body: deleted ? '' : body,
      attachment: mediaAssets && !deleted ? await this.media.toMedia(mediaAssets, origin) : null,
      createdAt: createdAt.toISOString(),
      editedAt: editedAt?.toISOString() ?? null,
      deleted,
      canEdit: open && rights.canEdit,
      canDelete: open && rights.canDelete,
      canReport: rights.canReport,
    };
  }
}
