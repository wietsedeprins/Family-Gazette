import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateMessageRequest,
  Message,
  MessagePage,
  MessageQuery,
  UpdateMessageRequest,
} from '@fgos/contracts';
import { isUniqueViolation, type Prisma, type PrismaClient } from '@fgos/database';
import { messageRights, type MessageStatus, type MessageType } from '@fgos/domain';
import { EntitlementService, planLimit } from '../billing/entitlement.service.js';
import { recordAudit } from '../common/audit.js';
import { assertOpen, type FamilyAccess } from '../families/family-member.service.js';
import { assertCurrent } from '../families/family.service.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { mediaFields, MediaService } from './media.service.js';

const fields = {
  id: true,
  familyId: true,
  authorId: true,
  messageType: true,
  body: true,
  sourceLocale: true,
  status: true,
  submittedAt: true,
  createdAt: true,
  updatedAt: true,
  users: { select: { displayName: true } },
  messageMedia: {
    orderBy: { sortOrder: 'asc' },
    select: { mediaAssets: { select: mediaFields } },
  },
  /** At most one row: whether an edition that was approved, and not reopened, holds this message. */
  editionMessages: {
    where: { editions: { approvedAt: { not: null }, status: { not: 'cancelled' } } },
    select: { editionId: true },
    take: 1,
  },
} satisfies Prisma.MessageSelect;

type MessageRow = Prisma.MessageGetPayload<{ select: typeof fields }>;

const rightsOf = (actor: FamilyAccess, { authorId, editionMessages }: MessageRow) =>
  messageRights(actor, { authorId, frozen: editionMessages.length > 0 });

/** Nobody but the author sees a message that was never submitted. */
const visibleTo = ({ familyId, userId }: FamilyAccess): Prisma.MessageWhereInput => ({
  familyId,
  status: { not: 'deleted' },
  OR: [{ authorId: userId }, { submittedAt: { not: null } }],
});

@Injectable()
export class MessageService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  /** Newest first. Submitting is what puts a message in the feed, so that moment counts. */
  async list(
    actor: FamilyAccess,
    { cursor, limit, status }: MessageQuery,
    origin: string,
  ): Promise<MessagePage> {
    const moment = status === 'submitted' ? 'submittedAt' : 'createdAt';
    const after = cursor && (await this.positionOf(actor, cursor, moment));
    const rows = await this.database.message.findMany({
      where: {
        AND: [
          visibleTo(actor),
          { status },
          after
            ? { OR: [{ [moment]: { lt: after } }, { [moment]: after, id: { lt: cursor } }] }
            : {},
        ],
      },
      orderBy: [{ [moment]: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: fields,
    });
    const { items, nextCursor } = toPage(rows, limit, (row) => this.toMessage(actor, row, origin));
    return { items: await Promise.all(items), nextCursor };
  }

  async create(
    actor: FamilyAccess,
    { mediaIds, ...content }: CreateMessageRequest,
    origin: string,
  ): Promise<Message> {
    assertOpen(actor);
    const { familyId, tenantId, userId } = actor;
    const now = new Date();
    return this.change(actor, origin, async (tx) => {
      const { id } = await tx.message.create({
        data: { ...content, familyId, tenantId, authorId: userId, createdAt: now, updatedAt: now },
        select: { id: true },
      });
      await this.setMedia(tx, actor, id, mediaIds, 0);
      return id;
    });
  }

  async get(actor: FamilyAccess, id: string, origin: string): Promise<Message> {
    return this.toMessage(actor, await this.find(this.database, actor, id), origin);
  }

  update(
    actor: FamilyAccess,
    id: string,
    { updatedAt, mediaIds, ...content }: UpdateMessageRequest,
    origin: string,
  ): Promise<Message> {
    return this.change(actor, origin, async (tx) => {
      const stored = await this.lock(tx, actor, id);
      this.assertEditable(actor, stored);
      assertCurrent(stored.updatedAt, updatedAt);
      if (mediaIds) await this.setMedia(tx, actor, id, mediaIds, stored.messageMedia.length);
      await tx.message.update({
        where: { id },
        data: {
          ...(content.body !== undefined && { body: content.body }),
          ...(content.messageType && { messageType: content.messageType }),
          ...(content.sourceLocale && { sourceLocale: content.sourceLocale }),
          updatedAt: new Date(),
        },
      });
      const changed = await this.find(tx, actor, id);
      this.assertNotEmpty(changed);
      if (stored.status === 'submitted') this.assertPhotosReady(changed);
      return id;
    });
  }

  /** Shows a draft to the family. A message that was submitted before stays where it is. */
  submit(actor: FamilyAccess, id: string, origin: string): Promise<Message> {
    return this.change(actor, origin, async (tx) => {
      const stored = await this.lock(tx, actor, id);
      if (stored.status === 'submitted' && stored.authorId === actor.userId) return id;
      this.assertEditable(actor, stored);
      if (stored.status !== 'draft') throw new ConflictException('This message is archived.');
      this.assertPhotosReady(stored);
      await this.entitlements.assertMessage(tx, actor.familyId);
      const now = new Date();
      await tx.message.update({
        where: { id },
        data: { status: 'submitted', submittedAt: now, updatedAt: now },
      });
      return id;
    });
  }

  archive(actor: FamilyAccess, id: string, origin: string): Promise<Message> {
    return this.putAside(actor, id, origin, true);
  }

  restore(actor: FamilyAccess, id: string, origin: string): Promise<Message> {
    return this.putAside(actor, id, origin, false);
  }

  /** The row stays, because editions point to it. */
  async remove(actor: FamilyAccess, id: string): Promise<void> {
    assertOpen(actor);
    await this.database.$transaction(async (tx) => {
      const stored = await this.lock(tx, actor, id);
      if (!rightsOf(actor, stored).canDelete) {
        this.assertNotFrozen(stored);
        throw new ForbiddenException('Your role does not allow this.');
      }
      const now = new Date();
      await tx.message.update({
        where: { id },
        data: { status: 'deleted', deletedAt: now, updatedAt: now },
      });
      await this.audit(tx, actor, 'message.deleted', stored);
    });
  }

  private putAside(
    actor: FamilyAccess,
    id: string,
    origin: string,
    aside: boolean,
  ): Promise<Message> {
    return this.change(actor, origin, async (tx) => {
      const stored = await this.lock(tx, actor, id);
      if (!rightsOf(actor, stored).canArchive) {
        throw new ForbiddenException('Your role does not allow this.');
      }
      if ((stored.status === 'archived') === aside) return id;
      const back = stored.submittedAt ? 'submitted' : 'draft';
      await tx.message.update({
        where: { id },
        data: { status: aside ? 'archived' : back, updatedAt: new Date() },
      });
      await this.audit(tx, actor, aside ? 'message.archived' : 'message.restored', stored);
      return id;
    });
  }

  /** Runs a change that gives the id of a message, and answers with that message. */
  private async change(
    actor: FamilyAccess,
    origin: string,
    run: (tx: Prisma.TransactionClient) => Promise<string>,
  ): Promise<Message> {
    assertOpen(actor);
    try {
      const row = await this.database.$transaction(async (tx) =>
        this.find(tx, actor, await run(tx)),
      );
      return await this.toMessage(actor, row, origin);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A photo is already in another message.');
      }
      throw error;
    }
  }

  private async setMedia(
    tx: Prisma.TransactionClient,
    actor: FamilyAccess,
    messageId: string,
    mediaIds: string[],
    current: number,
  ): Promise<void> {
    const { imagesPerMessage } = await this.media.limits(actor);
    // A family that moved to a smaller plan can still take photos out of an older message.
    if (mediaIds.length > Math.max(imagesPerMessage, current)) {
      throw planLimit(`A message holds at most ${imagesPerMessage} photos.`);
    }
    const usable = await tx.mediaAsset.count({
      where: {
        id: { in: mediaIds },
        familyId: actor.familyId,
        uploadedBy: actor.userId,
        chatMessage: null,
        OR: [{ messageMedia: null }, { messageMedia: { messageId } }],
      },
    });
    if (usable !== mediaIds.length) throw new BadRequestException('Invalid value for: mediaIds');
    await tx.messageMedia.deleteMany({ where: { messageId } });
    await tx.messageMedia.createMany({
      data: mediaIds.map((mediaAssetId, sortOrder) => ({ messageId, mediaAssetId, sortOrder })),
    });
  }

  private assertEditable(actor: FamilyAccess, message: MessageRow): void {
    if (rightsOf(actor, message).canEdit) return;
    if (message.authorId === actor.userId) this.assertNotFrozen(message);
    throw new ForbiddenException('Only the author can change a message.');
  }

  private assertNotFrozen({ editionMessages }: MessageRow): void {
    if (editionMessages.length > 0) {
      throw new ConflictException('This message is part of a finished gazette.');
    }
  }

  private assertNotEmpty({ body, messageMedia }: MessageRow): void {
    if (body === '' && messageMedia.length === 0) {
      throw new BadRequestException('Invalid value for: body');
    }
  }

  private assertPhotosReady({ messageMedia }: MessageRow): void {
    if (messageMedia.some(({ mediaAssets }) => mediaAssets.processingStatus !== 'ready')) {
      throw new ConflictException('Not every photo is ready.');
    }
  }

  private async positionOf(
    { familyId }: FamilyAccess,
    id: string,
    moment: 'submittedAt' | 'createdAt',
  ): Promise<Date> {
    // Also when it was archived or deleted since: the place in the list is still known.
    const row = await this.database.message.findFirst({
      where: { id, familyId },
      select: { submittedAt: true, createdAt: true },
    });
    const position = row?.[moment];
    if (!position) throw new BadRequestException('Invalid value for: cursor');
    return position;
  }

  private async find(
    database: Prisma.TransactionClient,
    actor: FamilyAccess,
    id: string,
  ): Promise<MessageRow> {
    const row = await database.message.findFirst({
      where: { AND: [{ id }, visibleTo(actor)] },
      select: fields,
    });
    if (!row) throw new NotFoundException('Not found.');
    return row;
  }

  private async lock(tx: Prisma.TransactionClient, actor: FamilyAccess, id: string) {
    await tx.$queryRaw`SELECT 1 FROM messages WHERE id = ${id}::uuid FOR UPDATE`;
    return this.find(tx, actor, id);
  }

  private async toMessage(actor: FamilyAccess, row: MessageRow, origin: string): Promise<Message> {
    return {
      id: row.id,
      familyId: row.familyId,
      authorName: row.users.displayName,
      messageType: row.messageType as MessageType,
      body: row.body,
      sourceLocale: row.sourceLocale,
      status: row.status as MessageStatus,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      media: await Promise.all(
        row.messageMedia.map(({ mediaAssets }) => this.media.toMedia(mediaAssets, origin)),
      ),
      ...rightsOf(actor, row),
    };
  }

  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: FamilyAccess,
    action: 'message.archived' | 'message.restored' | 'message.deleted',
    { id, authorId }: MessageRow,
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'message',
      resourceId: id,
      metadata: { by: authorId === userId ? 'author' : 'family' },
    });
  }
}
