import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AssistanceSettings,
  RequestTranslations,
  Translation,
  TranslationList,
  TranslationOverview,
  TranslationOverviewQuery,
  UpdateTranslationRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { hasPermission, messageRights, sameLanguage, type TenantRole } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { MessageService } from '../content/message.service.js';
import { assertOpen, type FamilyAccess } from '../families/family-member.service.js';
import { assertCurrent } from '../families/family.service.js';
import { DATABASE } from '../infrastructure.js';
import { AssistanceQueue } from './assistance-queue.js';

const requestLimit = { name: 'translate', max: 200, windowSeconds: 3_600 };

const fields = {
  id: true,
  messageId: true,
  locale: true,
  version: true,
  status: true,
  failure: true,
  reviewStatus: true,
  translatedBody: true,
  sourceLocale: true,
  sourceBody: true,
  provider: true,
  providerVersion: true,
  createdAt: true,
  completedAt: true,
  reviewedAt: true,
  updatedAt: true,
  reviewer: { select: { displayName: true } },
  messages: { select: { body: true, sourceLocale: true, authorId: true } },
} satisfies Prisma.MessageTranslationSelect;

type TranslationRow = Prisma.MessageTranslationGetPayload<{ select: typeof fields }>;

const isOutdated = ({ messages, sourceBody, sourceLocale }: TranslationRow) =>
  messages.body !== sourceBody || messages.sourceLocale !== sourceLocale;

function toTranslation(row: TranslationRow): Translation {
  return {
    id: row.id,
    messageId: row.messageId,
    locale: row.locale,
    version: row.version,
    // The database's check constraints guarantee these three unions.
    status: row.status as Translation['status'],
    failure: row.failure as Translation['failure'],
    reviewStatus: row.reviewStatus as Translation['reviewStatus'],
    body: row.translatedBody,
    sourceLocale: row.sourceLocale,
    outdated: isOutdated(row),
    provider: row.provider,
    providerVersion: row.providerVersion,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewerName: row.reviewer?.displayName ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class TranslationService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(AssistanceQueue) private readonly queue: AssistanceQueue,
    @Inject(MessageService) private readonly messages: MessageService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  async settings({ tenantId, userId }: FamilyAccess): Promise<AssistanceSettings> {
    const { externalAiEnabled, tenantMemberships } = await this.database.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: {
        externalAiEnabled: true,
        tenantMemberships: { where: { userId, status: 'active' }, select: { role: true } },
      },
    });
    const role = tenantMemberships[0]?.role as TenantRole | undefined;
    return {
      tenantId,
      externalAiEnabled,
      canChange: role !== undefined && hasPermission(role, 'settings:manage'),
    };
  }

  async list(actor: FamilyAccess, messageId: string): Promise<TranslationList> {
    await this.findMessage(this.database, actor, messageId);
    return { items: (await this.latest([messageId])).map(toTranslation) };
  }

  async overview(
    actor: FamilyAccess,
    { locale, ...query }: TranslationOverviewQuery,
    origin: string,
  ): Promise<TranslationOverview> {
    const page = await this.messages.list(actor, { ...query, status: 'submitted' }, origin);
    const rows = await this.latest(
      page.items.map(({ id }) => id),
      locale,
    );
    const byMessage = new Map(rows.map((row) => [row.messageId, toTranslation(row)]));
    return {
      items: page.items.map((message) => ({
        message,
        translation: byMessage.get(message.id) ?? null,
      })),
      nextCursor: page.nextCursor,
    };
  }

  /** Makes what is missing, tries again what failed, and leaves alone what still fits. */
  async request(
    actor: FamilyAccess,
    messageId: string,
    { targetLocales, again }: RequestTranslations,
  ): Promise<TranslationList> {
    assertOpen(actor);
    await this.limiter.consume(requestLimit, actor.userId);
    const wanted = await this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM messages WHERE id = ${messageId}::uuid FOR UPDATE`;
      const message = await this.findMessage(tx, actor, messageId);
      this.assertMayTranslate(actor, message.authorId);
      if (message.status !== 'submitted') {
        throw new ConflictException('Only a message that the family can see is translated.');
      }
      if (message.body === '') throw new ConflictException('This message has no words.');
      if (targetLocales.some((locale) => sameLanguage(locale, message.sourceLocale))) {
        throw new BadRequestException('Invalid value for: targetLocales');
      }
      const { externalAiEnabled } = await tx.tenant.findUniqueOrThrow({
        where: { id: actor.tenantId },
        select: { externalAiEnabled: true },
      });
      if (!externalAiEnabled) {
        throw new ConflictException('External processing is turned off for this account.');
      }

      const jobs: { id: string; again: boolean }[] = [];
      const latest = new Map(
        (await this.latest([messageId], undefined, tx)).map((t) => [t.locale, t]),
      );
      for (const locale of targetLocales) {
        const current = latest.get(locale);
        if (current?.status === 'queued') {
          // The earlier call may have stopped between the database and the queue.
          jobs.push({ id: current.id, again: false });
        } else if (current?.status === 'failed') {
          await tx.messageTranslation.update({
            where: { id: current.id },
            data: { status: 'queued', failure: null, updatedAt: new Date() },
          });
          jobs.push({ id: current.id, again: true });
        } else if (!current || again || isOutdated(current)) {
          const { id } = await tx.messageTranslation.create({
            data: {
              messageId,
              locale,
              version: (current?.version ?? 0) + 1,
              sourceLocale: message.sourceLocale,
              sourceBody: message.body,
              requestedBy: actor.userId,
            },
            select: { id: true },
          });
          jobs.push({ id, again: false });
        }
      }
      return jobs;
    });
    for (const job of wanted) {
      try {
        await this.queue.translate(job.id, job.again);
      } catch {
        // Without a queue nothing would ever happen; as `failed` it can be asked again.
        await this.database.messageTranslation.updateMany({
          where: { id: job.id, status: 'queued' },
          data: { status: 'failed', failure: 'unavailable', updatedAt: new Date() },
        });
      }
    }
    return this.list(actor, messageId);
  }

  /** The words of a person. They still have to be approved. */
  update(
    actor: FamilyAccess,
    id: string,
    { body, updatedAt }: UpdateTranslationRequest,
  ): Promise<Translation> {
    return this.review(actor, id, updatedAt, ({ messages }) => ({
      translatedBody: body,
      reviewStatus: 'reviewed',
      // Written next to the message as it is now.
      sourceBody: messages.body,
      sourceLocale: messages.sourceLocale,
    }));
  }

  approve(actor: FamilyAccess, id: string, updatedAt: string): Promise<Translation> {
    return this.review(actor, id, updatedAt, (row) => {
      if (isOutdated(row)) {
        throw new ConflictException('The message changed after this translation was made.');
      }
      return { reviewStatus: 'approved' };
    });
  }

  /** Takes an approval back. */
  withdraw(actor: FamilyAccess, id: string, updatedAt: string): Promise<Translation> {
    return this.review(actor, id, updatedAt, ({ reviewStatus }) => {
      if (reviewStatus !== 'approved') throw new ConflictException('This is not approved.');
      return { reviewStatus: 'reviewed' };
    });
  }

  private review(
    actor: FamilyAccess,
    id: string,
    seen: string,
    change: (row: TranslationRow) => {
      reviewStatus: string;
      translatedBody?: string;
      sourceBody?: string;
      sourceLocale?: string;
    },
  ): Promise<Translation> {
    assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      // The message as well: its words must not change between the check and the approval.
      await tx.$queryRaw`
        SELECT 1 FROM messages m JOIN message_translations t ON t.message_id = m.id
        WHERE t.id = ${id}::uuid FOR UPDATE`;
      const row = await tx.messageTranslation.findFirst({
        where: { id, messages: { familyId: actor.familyId, status: 'submitted' } },
        select: fields,
      });
      if (!row) throw new NotFoundException('Not found.');
      this.assertMayTranslate(actor, row.messages.authorId);
      if (row.status !== 'ready') throw new ConflictException('This translation is not ready.');
      const newer = await tx.messageTranslation.count({
        where: { messageId: row.messageId, locale: row.locale, version: { gt: row.version } },
      });
      if (newer > 0) throw new ConflictException('There is a newer translation.');
      assertCurrent(row.updatedAt, seen);
      const now = new Date();
      const data = change(row);
      const changed = await tx.messageTranslation.update({
        where: { id },
        data: { ...data, reviewedBy: actor.userId, reviewedAt: now, updatedAt: now },
        select: fields,
      });
      if (data.reviewStatus === 'approved') {
        await recordAudit(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'translation.approved',
          resourceType: 'translation',
          resourceId: id,
          metadata: { locale: row.locale },
        });
      }
      return toTranslation(changed);
    });
  }

  private latest(
    messageIds: string[],
    locale?: string,
    database: Prisma.TransactionClient = this.database,
  ): Promise<TranslationRow[]> {
    return database.messageTranslation.findMany({
      where: { messageId: { in: messageIds }, ...(locale && { locale }) },
      distinct: ['messageId', 'locale'],
      orderBy: [{ messageId: 'asc' }, { locale: 'asc' }, { version: 'desc' }],
      select: fields,
    });
  }

  private async findMessage(
    database: Prisma.TransactionClient,
    { familyId, userId }: FamilyAccess,
    id: string,
  ) {
    const message = await database.message.findFirst({
      where: {
        id,
        familyId,
        status: { not: 'deleted' },
        OR: [{ authorId: userId }, { submittedAt: { not: null } }],
      },
      select: { authorId: true, body: true, sourceLocale: true, status: true },
    });
    if (!message) throw new NotFoundException('Not found.');
    return message;
  }

  private assertMayTranslate(actor: FamilyAccess, authorId: string): void {
    if (!messageRights(actor, { authorId, frozen: false }).canTranslate) {
      throw new ForbiddenException('Your role does not allow this.');
    }
  }
}
