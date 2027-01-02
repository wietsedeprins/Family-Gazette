import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ApproveEditionRequest,
  ArrangePageRequest,
  ComposeEditionRequest,
  CreateEdition,
  DigitalEdition,
  Edition,
  EditionDetail,
  EditionPage,
  EditionPageArrangements,
  EditionPreview,
  EditionQuery,
} from '@fgos/contracts';
import { isUniqueViolation, type Prisma, type PrismaClient } from '@fgos/database';
import {
  type EditionFailure,
  type EditionGrouping,
  editionRights,
  type EditionStatus,
  hasFamilyPermission,
  pageImageKey,
  variantKey,
  publishedEditionStatuses,
  type PublicationType,
} from '@fgos/domain';
import type { ObjectStorage } from '@fgos/integrations';
import {
  type ContentSnapshot,
  contentSnapshotSchema,
  documentReportSchema,
  layoutSnapshotSchema,
  rearrangePage,
  sketchPage,
} from '@fgos/publication';
import { EntitlementService } from '../billing/entitlement.service.js';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { messagesInPeriod } from '../content/messages-in-period.js';
import { assertCurrent } from '../families/family.service.js';
import { assertOpen, type FamilyAccess } from '../families/family-member.service.js';
import { findGazetteRecipient } from '../families/gazette-recipient.js';
import { DATABASE, STORAGE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { EditionComposer } from './edition-composer.js';
import { PublicationQueue } from './publication-queue.js';

/** Drawing pages keeps a worker busy for a while. */
const composeLimit = { name: 'compose-edition', max: 60, windowSeconds: 3_600 };
/** More new messages than this is shown as this many. */
const maxNewMessages = 100;

const fields = {
  id: true,
  familyId: true,
  recipientId: true,
  publicationType: true,
  periodStart: true,
  periodEnd: true,
  locale: true,
  title: true,
  grouping: true,
  seriesId: true,
  version: true,
  status: true,
  failure: true,
  composedAt: true,
  approvedAt: true,
  createdAt: true,
  updatedAt: true,
  recipients: { select: { displayName: true } },
  generatedDocuments: {
    select: {
      documentType: true,
      storageKey: true,
      pageCount: true,
      checksumSha256: true,
      fileSizeBytes: true,
    },
  },
  _count: { select: { editionMessages: true } },
} satisfies Prisma.EditionSelect;

type EditionRow = Prisma.EditionGetPayload<{ select: typeof fields }>;
type Right = keyof ReturnType<typeof editionRights>;

const rightsOf = ({ role }: FamilyAccess, { status, approvedAt }: EditionRow) =>
  editionRights(role, { status: status as EditionStatus, approved: approvedAt !== null });
const documentOf = ({ generatedDocuments }: EditionRow, type: string) =>
  generatedDocuments.find(({ documentType }) => documentType === type);
const toDay = (date: Date) => date.toISOString().slice(0, 10);

/** Everyone in the family reads what is finished. What is being made is for who makes it. */
const visibleTo = ({ familyId, role }: FamilyAccess): Prisma.EditionWhereInput => ({
  familyId,
  ...(!hasFamilyPermission(role, 'editions:manage') && {
    status: { in: [...publishedEditionStatuses] },
  }),
});

@Injectable()
export class EditionService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
    @Inject(EditionComposer) private readonly composer: EditionComposer,
    @Inject(PublicationQueue) private readonly queue: PublicationQueue,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  /** The latest version of each edition, with the most recent period first. */
  async list(
    actor: FamilyAccess,
    { cursor, limit, recipientId }: EditionQuery,
    origin: string,
  ): Promise<EditionPage> {
    const { familyId } = actor;
    const statuses = hasFamilyPermission(actor.role, 'editions:manage')
      ? null
      : [...publishedEditionStatuses];
    const after = cursor
      ? await this.database.edition.findFirst({
          where: { id: cursor, familyId },
          select: { periodEnd: true },
        })
      : undefined;
    if (after === null) throw new BadRequestException('Invalid value for: cursor');
    const found = await this.database.$queryRaw<{ id: string }[]>`
      SELECT id FROM (
        SELECT DISTINCT ON (series_id) id, period_end
        FROM editions
        WHERE family_id = ${familyId}::uuid AND status <> 'cancelled'
          AND (${statuses}::text[] IS NULL OR status = ANY(${statuses}::text[]))
          AND (${recipientId ?? null}::uuid IS NULL OR recipient_id = ${recipientId ?? null}::uuid)
        ORDER BY series_id, version DESC
      ) latest
      WHERE ${cursor ?? null}::uuid IS NULL
        OR (period_end, id) < (${after ? toDay(after.periodEnd) : null}::date, ${cursor ?? null}::uuid)
      ORDER BY period_end DESC, id DESC
      LIMIT ${limit + 1}`;
    const rows = await this.database.edition.findMany({
      where: { id: { in: found.map(({ id }) => id) } },
      select: fields,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const ordered = found.flatMap(({ id }) => byId.get(id) ?? []);
    const { items, nextCursor } = toPage(ordered, limit, (row) =>
      this.toEdition(actor, row, origin),
    );
    return { items: await Promise.all(items), nextCursor };
  }

  async create(
    actor: FamilyAccess,
    edition: CreateEdition,
    origin: string,
  ): Promise<EditionDetail> {
    assertOpen(actor);
    const { familyId, tenantId, userId } = actor;
    const { recipientId, periodStart, periodEnd, locale, title, ...choices } = edition;
    const recipient = await findGazetteRecipient(this.database, actor, recipientId);
    const id = await this.changing(async (tx) => {
      await this.entitlements.assertEdition(tx, familyId, edition);
      const row = await tx.edition.create({
        data: {
          ...choices,
          familyId,
          tenantId,
          recipientId,
          periodStart: new Date(periodStart),
          periodEnd: new Date(periodEnd),
          locale: locale ?? recipient.preferredLocale,
          title: title ?? null,
          createdBy: userId,
        },
        select: { id: true },
      });
      await this.audit(tx, actor, 'edition.created', row.id, { type: edition.publicationType });
      return row.id;
    });
    return this.get(actor, id, origin);
  }

  async get(actor: FamilyAccess, id: string, origin: string): Promise<EditionDetail> {
    return this.toDetail(actor, await this.find(this.database, actor, id), origin);
  }

  /**
   * Copies the messages and lets the worker make the pages. Pages that exist already stay: then it
   * makes a next version, and the answer has another id.
   */
  async compose(
    actor: FamilyAccess,
    editionId: string,
    { title, grouping }: ComposeEditionRequest,
    origin: string,
  ): Promise<EditionDetail> {
    assertOpen(actor);
    await this.limiter.consume(composeLimit, actor.userId);
    const id = await this.changing(async (tx) => {
      // Before the messages are read, so a change from now on counts as later.
      const composedAt = new Date();
      const stored = await this.lockFor(tx, actor, editionId, 'canCompose');
      const { displayName } = await findGazetteRecipient(tx, actor, stored.recipientId);
      const chosen = {
        title: title === undefined ? stored.title : title,
        grouping: grouping ?? stored.grouping,
      };
      const target =
        stored.status === 'draft' ? editionId : await this.nextVersion(tx, actor, stored);
      const { familyId, recipientId, locale, periodStart, periodEnd } = stored;
      const content = await this.composer.freeze(tx, {
        familyId,
        recipientId,
        recipientName: displayName,
        publicationType: stored.publicationType as PublicationType,
        title: chosen.title,
        grouping: chosen.grouping as EditionGrouping,
        locale,
        periodStart,
        periodEnd,
        arrangements: await this.arrangedBefore(tx, stored),
      });
      await tx.editionMessage.createMany({
        data: content.messages.map((message, sortOrder) => ({
          editionId: target,
          messageId: message.id,
          sortOrder,
        })),
      });
      await tx.editionMedia.createMany({
        data: content.messages.flatMap(({ photos }) =>
          photos.map(({ mediaId }) => ({ editionId: target, mediaAssetId: mediaId })),
        ),
      });
      await tx.edition.update({
        where: { id: target },
        data: {
          ...chosen,
          status: 'composing',
          contentSnapshot: content,
          composedAt,
          updatedAt: composedAt,
        },
      });
      await this.audit(tx, actor, 'edition.composed', target);
      return target;
    });
    await this.hand(id, 'composing', () => this.queue.compose(id));
    return this.get(actor, id, origin);
  }

  /** How a page looks in every arrangement that fits what is on it. */
  async arrangements(
    actor: FamilyAccess,
    id: string,
    number: number,
    origin: string,
  ): Promise<EditionPageArrangements> {
    await this.find(this.database, actor, id);
    const { content, layout } = await this.snapshotsOf(this.database, id);
    const page = layout.pages[number - 1];
    if (!page?.hanging) throw new NotFoundException('Not found.');
    const { hanging, cards } = page;
    const ids = cards.flatMap(({ photos }) => photos.map(({ mediaId }) => mediaId));
    const { trimWidthMm: widthMm, trimHeightMm: heightMm } = layout.spec;
    return {
      page: number,
      pageCount: layout.pages.length,
      widthMm,
      heightMm,
      photoCount: ids.length,
      arrangement: hanging.arrangement,
      automatic: hanging.automatic,
      options: hanging.options.flatMap((arrangement) => {
        const made = rearrangePage(layout, content, number, arrangement);
        if (!made) return [];
        return [{ arrangement, sketch: sketchPage(layout, made, content.publicationType) }];
      }),
      photos: await Promise.all(
        ids.map(async (mediaId) => ({
          mediaId,
          url: await this.storage.signDownload(variantKey(mediaId, 'display'), origin),
        })),
      ),
    };
  }

  /**
   * Hangs the messages of one page in another way. All words, photos and other pages stay as they
   * are, so this starts from the same snapshot and leaves later changes of the family alone.
   */
  async arrange(
    actor: FamilyAccess,
    editionId: string,
    number: number,
    { arrangement, updatedAt }: ArrangePageRequest,
    origin: string,
  ): Promise<EditionDetail> {
    assertOpen(actor);
    await this.limiter.consume(composeLimit, actor.userId);
    const id = await this.changing(async (tx) => {
      const stored = await this.lockFor(tx, actor, editionId, 'canCompose');
      assertCurrent(stored.updatedAt, updatedAt);
      await findGazetteRecipient(tx, actor, stored.recipientId);
      const { content, layout } = await this.snapshotsOf(tx, editionId);
      const page = layout.pages[number - 1];
      const [first] = page?.cards ?? [];
      if (!page?.hanging || !first) throw new NotFoundException('Not found.');
      const wanted = arrangement ?? page.hanging.automatic;
      if (!page.hanging.options.includes(wanted)) {
        throw new ConflictException('The messages on this page do not fit in that arrangement.');
      }
      if (wanted === page.hanging.arrangement) return editionId;
      const messageIds = page.cards.map(({ messageId }) => messageId);
      const others = content.choices.arrangements.filter(
        (choice) => choice.part !== first.part || choice.messageIds.join() !== messageIds.join(),
      );
      const arrangements =
        arrangement === null
          ? others
          : [...others, { messageIds, part: first.part, arrangement: wanted }];
      const target = await this.nextVersion(tx, actor, stored);
      await tx.$executeRaw`
        INSERT INTO edition_messages (edition_id, message_id, sort_order)
        SELECT ${target}::uuid, message_id, sort_order
        FROM edition_messages WHERE edition_id = ${editionId}::uuid`;
      await tx.$executeRaw`
        INSERT INTO edition_media (edition_id, media_asset_id)
        SELECT ${target}::uuid, media_asset_id
        FROM edition_media WHERE edition_id = ${editionId}::uuid`;
      await tx.edition.update({
        where: { id: target },
        data: {
          status: 'composing',
          contentSnapshot: { ...content, choices: { ...content.choices, arrangements } },
          // The messages are still those of then, so what changed since counts as later.
          composedAt: stored.composedAt,
          updatedAt: new Date(),
        },
      });
      await this.audit(tx, actor, 'edition.arranged', target);
      return target;
    });
    if (id !== editionId) await this.hand(id, 'composing', () => this.queue.compose(id));
    return this.get(actor, id, origin);
  }

  private async snapshotsOf(database: Prisma.TransactionClient, id: string) {
    const { contentSnapshot, layoutSnapshot } = await database.edition.findUniqueOrThrow({
      where: { id },
      select: { contentSnapshot: true, layoutSnapshot: true },
    });
    if (!contentSnapshot || !layoutSnapshot) {
      throw new ConflictException('The pages are not ready yet.');
    }
    return {
      content: contentSnapshotSchema.parse(contentSnapshot),
      layout: layoutSnapshotSchema.parse(layoutSnapshot),
    };
  }

  /** What somebody arranged by hand in the version before, for the pages that stay the same. */
  private async arrangedBefore(
    database: Prisma.TransactionClient,
    { familyId, seriesId }: EditionRow,
  ): Promise<ContentSnapshot['choices']['arrangements']> {
    const before = await database.edition.findFirst({
      where: { familyId, seriesId, composedAt: { not: null } },
      orderBy: { version: 'desc' },
      select: { contentSnapshot: true },
    });
    if (!before?.contentSnapshot) return [];
    return contentSnapshotSchema.parse(before.contentSnapshot).choices.arrangements;
  }

  /** From here on nothing in this version changes, and the worker makes the files for print. */
  async approve(
    actor: FamilyAccess,
    id: string,
    { updatedAt }: ApproveEditionRequest,
    origin: string,
  ): Promise<EditionDetail> {
    assertOpen(actor);
    await this.changing(async (tx) => {
      // The authors wait, so nobody changes a message in the moment that it is approved.
      await tx.$queryRaw`
        SELECT 1 FROM messages WHERE family_id = ${actor.familyId}::uuid AND id IN
          (SELECT message_id FROM edition_messages WHERE edition_id = ${id}::uuid)
        ORDER BY id FOR SHARE`;
      const stored = await this.lockFor(tx, actor, id, 'canApprove');
      assertCurrent(stored.updatedAt, updatedAt);
      await findGazetteRecipient(tx, actor, stored.recipientId);
      if (await this.isOutdated(tx, stored)) {
        throw new ConflictException('A message changed after this was composed. Compose it again.');
      }
      if ((await this.issuesOf(tx, id)).some(({ severity }) => severity === 'error')) {
        throw new ConflictException('The pages still have errors.');
      }
      const now = new Date();
      await tx.edition.update({
        where: { id },
        data: { status: 'approved', approvedAt: now, approvedBy: actor.userId, updatedAt: now },
      });
      await this.audit(tx, actor, 'edition.approved', id);
      return id;
    });
    await this.hand(id, 'approved', () => this.queue.render(id));
    return this.get(actor, id, origin);
  }

  /** Once more for an approved edition of which the files went wrong. */
  async render(actor: FamilyAccess, id: string, origin: string): Promise<EditionDetail> {
    assertOpen(actor);
    await this.limiter.consume(composeLimit, actor.userId);
    await this.changing(async (tx) => {
      await this.lockFor(tx, actor, id, 'canRender');
      await tx.edition.update({
        where: { id },
        data: { status: 'approved', failure: null, updatedAt: new Date() },
      });
      return id;
    });
    await this.hand(id, 'approved', () => this.queue.render(id));
    return this.get(actor, id, origin);
  }

  async cancel(actor: FamilyAccess, id: string, origin: string): Promise<EditionDetail> {
    assertOpen(actor);
    await this.changing(async (tx) => {
      await this.lockFor(tx, actor, id, 'canCancel');
      await this.setAside(tx, id);
      await this.audit(tx, actor, 'edition.cancelled', id);
      return id;
    });
    return this.get(actor, id, origin);
  }

  /** Starts a correction. What was sent stays on record; what was not is withdrawn. */
  async reopen(actor: FamilyAccess, editionId: string, origin: string): Promise<EditionDetail> {
    assertOpen(actor);
    const id = await this.changing(async (tx) => {
      const stored = await this.lockFor(tx, actor, editionId, 'canReopen');
      await findGazetteRecipient(tx, actor, stored.recipientId);
      const next = await this.nextVersion(tx, actor, stored);
      await this.audit(tx, actor, 'edition.reopened', editionId, { next });
      return next;
    });
    return this.get(actor, id, origin);
  }

  async preview(actor: FamilyAccess, id: string, origin: string): Promise<EditionPreview> {
    const row = await this.find(this.database, actor, id);
    const document = documentOf(row, 'preview');
    if (!document) throw new ConflictException('The pages are not ready yet.');
    const { layout } = await this.snapshotsOf(this.database, id);
    const isOpen = rightsOf(actor, row).canCompose;
    return {
      url: await this.storage.signDownload(document.storageKey, origin),
      pages: (await this.pagesOf(document, origin)).map((page) => {
        const options = layout.pages[page.number - 1]?.hanging?.options ?? [];
        return { ...page, canArrange: isOpen && options.length > 1 };
      }),
    };
  }

  async digital(actor: FamilyAccess, id: string, origin: string): Promise<DigitalEdition> {
    const row = await this.find(this.database, actor, id);
    const [document, preview] = [documentOf(row, 'digital_pdf'), documentOf(row, 'preview')];
    if (!document || !preview || !this.isPublished(row)) {
      throw new ConflictException('The digital edition is not ready yet.');
    }
    const { contentSnapshot } = await this.database.edition.findUniqueOrThrow({
      where: { id },
      select: { contentSnapshot: true },
    });
    const { messages } = contentSnapshotSchema.parse(contentSnapshot);
    return {
      url: await this.storage.signDownload(document.storageKey, origin),
      pageCount: document.pageCount,
      sizeBytes: Number(document.fileSizeBytes),
      checksumSha256: document.checksumSha256,
      pages: await this.pagesOf(preview, origin),
      articles: messages.map(({ id: messageId, authorName, date, text, textLocale }) => ({
        id: messageId,
        authorName,
        date,
        text,
        locale: textLocale,
      })),
    };
  }

  private isPublished({ status }: EditionRow): boolean {
    return (publishedEditionStatuses as readonly string[]).includes(status);
  }

  private pagesOf(
    { storageKey, pageCount }: { storageKey: string; pageCount: number },
    origin: string,
  ) {
    return Promise.all(
      Array.from({ length: pageCount }, async (_, index) => ({
        number: index + 1,
        url: await this.storage.signDownload(pageImageKey(storageKey, index + 1), origin),
      })),
    );
  }

  private async changing(run: (tx: Prisma.TransactionClient) => Promise<string>): Promise<string> {
    try {
      return await this.database.$transaction(run, { timeout: 15_000 });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Somebody is already making this edition.');
      }
      throw error;
    }
  }

  /** Without a queue nothing would ever happen; as `failed` it can be asked again. */
  private async hand(id: string, status: EditionStatus, add: () => Promise<void>): Promise<void> {
    try {
      await add();
    } catch {
      await this.database.edition.updateMany({
        where: { id, status },
        data: { status: 'failed', failure: 'unavailable', updatedAt: new Date() },
      });
    }
  }

  private async nextVersion(
    tx: Prisma.TransactionClient,
    actor: FamilyAccess,
    stored: EditionRow,
  ): Promise<string> {
    const newer = await tx.edition.count({
      where: { seriesId: stored.seriesId, version: { gt: stored.version } },
    });
    if (newer > 0) throw new ConflictException('There already is a newer version.');
    if (!['shipped', 'delivered'].includes(stored.status)) await this.setAside(tx, stored.id);
    const { familyId, recipientId, publicationType, periodStart, periodEnd } = stored;
    const { locale, title, grouping, seriesId } = stored;
    const { id } = await tx.edition.create({
      data: {
        tenantId: actor.tenantId,
        createdBy: actor.userId,
        familyId,
        recipientId,
        publicationType,
        periodStart,
        periodEnd,
        locale,
        title,
        grouping,
        seriesId,
        version: stored.version + 1,
      },
      select: { id: true },
    });
    return id;
  }

  private async setAside(tx: Prisma.TransactionClient, id: string): Promise<void> {
    await tx.edition.update({
      where: { id },
      data: { status: 'cancelled', failure: null, updatedAt: new Date() },
    });
  }

  private async find(
    database: Prisma.TransactionClient,
    actor: FamilyAccess,
    id: string,
  ): Promise<EditionRow> {
    const row = await database.edition.findFirst({
      where: { AND: [{ id }, visibleTo(actor)] },
      select: fields,
    });
    if (!row) throw new NotFoundException('Not found.');
    return row;
  }

  private async lockFor(
    tx: Prisma.TransactionClient,
    actor: FamilyAccess,
    id: string,
    right: Right,
  ): Promise<EditionRow> {
    await tx.$queryRaw`SELECT 1 FROM editions WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await this.find(tx, actor, id);
    if (!rightsOf(actor, row)[right]) {
      throw new ConflictException('This is not possible in the current state of the edition.');
    }
    return row;
  }

  /** Whether the snapshot still says what the family says. */
  private async isOutdated(
    database: Prisma.TransactionClient,
    { id, composedAt, approvedAt, locale }: EditionRow,
  ): Promise<boolean> {
    if (!composedAt || approvedAt) return false;
    const changed = await database.editionMessage.count({
      where: {
        editionId: id,
        messages: {
          OR: [
            { status: { not: 'submitted' } },
            { updatedAt: { gt: composedAt } },
            { messageTranslations: { some: { locale, reviewedAt: { gt: composedAt } } } },
          ],
        },
      },
    });
    return changed > 0;
  }

  private async issuesOf(database: Prisma.TransactionClient, editionId: string) {
    const document = await database.generatedDocument.findUnique({
      where: { editionId_documentType: { editionId, documentType: 'preview' } },
      select: { validationReport: true },
    });
    return document ? documentReportSchema.parse(document.validationReport).issues : [];
  }

  private async newMessages(row: EditionRow): Promise<number> {
    if (row.approvedAt || !row.composedAt) return 0;
    const known = row._count.editionMessages;
    const found = await messagesInPeriod(this.database, row.familyId, row, known + maxNewMessages);
    const included = await this.database.editionMessage.count({
      where: { editionId: row.id, messageId: { in: found.map(({ id }) => id) } },
    });
    return found.length - included;
  }

  private async toDetail(
    actor: FamilyAccess,
    row: EditionRow,
    origin: string,
  ): Promise<EditionDetail> {
    // Who only reads gets a finished edition, and has nothing to judge.
    const manages = hasFamilyPermission(actor.role, 'editions:manage');
    return {
      ...(await this.toEdition(actor, row, origin)),
      issues: manages ? await this.issuesOf(this.database, row.id) : [],
      outdated: await this.isOutdated(this.database, row),
      newMessageCount: await this.newMessages(row),
    };
  }

  private async toEdition(actor: FamilyAccess, row: EditionRow, origin: string): Promise<Edition> {
    const preview = documentOf(row, 'preview');
    return {
      id: row.id,
      familyId: row.familyId,
      recipient: { id: row.recipientId, displayName: row.recipients.displayName },
      // The database's check constraints guarantee these unions.
      publicationType: row.publicationType as PublicationType,
      periodStart: toDay(row.periodStart),
      periodEnd: toDay(row.periodEnd),
      locale: row.locale,
      title: row.title,
      grouping: row.grouping as EditionGrouping,
      version: row.version,
      status: row.status as EditionStatus,
      failure: row.failure as EditionFailure | null,
      messageCount: row._count.editionMessages,
      pageCount: preview?.pageCount ?? null,
      coverUrl: preview
        ? await this.storage.signDownload(pageImageKey(preview.storageKey, 1), origin)
        : null,
      composedAt: row.composedAt?.toISOString() ?? null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      ...rightsOf(actor, row),
    };
  }

  /** What an edition is about stays out of the log; only that it was touched is kept. */
  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: FamilyAccess,
    action:
      | 'edition.created'
      | 'edition.composed'
      | 'edition.arranged'
      | 'edition.approved'
      | 'edition.cancelled'
      | 'edition.reopened',
    resourceId: string,
    metadata?: Record<string, string>,
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'edition',
      resourceId,
      ...(metadata && { metadata }),
    });
  }
}
