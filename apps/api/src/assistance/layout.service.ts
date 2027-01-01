import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type LatestLayoutRun,
  layoutProposalSchema,
  type LayoutRun,
  type RequestLayout,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { isQuote, sameLanguage } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { assertOpen, type FamilyAccess } from '../families/family-member.service.js';
import { DATABASE } from '../infrastructure.js';
import { AssistanceQueue } from './assistance-queue.js';

const requestLimit = { name: 'layout', max: 30, windowSeconds: 3_600 };
const maxMessages = 200;

const withSuggestions = {
  suggestions: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.LayoutRunInclude;
type RunRow = Prisma.LayoutRunGetPayload<{ include: typeof withSuggestions }>;

const toDay = (date: Date) => date.toISOString().slice(0, 10);

@Injectable()
export class LayoutService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(AssistanceQueue) private readonly queue: AssistanceQueue,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  async request(
    actor: FamilyAccess,
    { recipientId, periodStart, periodEnd }: RequestLayout,
  ): Promise<LayoutRun> {
    assertOpen(actor);
    await this.limiter.consume(requestLimit, actor.userId);
    const { familyId, tenantId, userId } = actor;
    const recipient = await this.findRecipient(actor, recipientId);
    const period = { periodStart: new Date(periodStart), periodEnd: new Date(periodEnd) };
    const messages = await this.messagesIn(this.database, familyId, period);
    if (messages.length === 0) throw new ConflictException('There are no messages in this period.');
    if (messages.length > maxMessages) {
      throw new ConflictException(`A period holds at most ${maxMessages} messages.`);
    }
    const { id } = await this.database.layoutRun.create({
      data: {
        tenantId,
        familyId,
        recipientId,
        ...period,
        locale: recipient.preferredLocale,
        messageIds: messages.map((message) => message.id),
        requestedBy: userId,
      },
      select: { id: true },
    });
    try {
      await this.queue.suggestLayout(id);
    } catch {
      await this.database.layoutRun.updateMany({
        where: { id, status: 'queued' },
        data: { status: 'failed', failure: 'unavailable' },
      });
    }
    const run = await this.database.layoutRun.findUniqueOrThrow({
      where: { id },
      include: withSuggestions,
    });
    return this.toRun(this.database, run);
  }

  async latest(actor: FamilyAccess, recipientId: string): Promise<LatestLayoutRun> {
    await this.findRecipient(actor, recipientId);
    const run = await this.database.layoutRun.findFirst({
      where: { recipientId, familyId: actor.familyId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: withSuggestions,
    });
    return { run: run && (await this.toRun(this.database, run)) };
  }

  /** Only a person decides, one suggestion at a time. Nothing in a message ever changes. */
  decide(
    actor: FamilyAccess,
    suggestionId: string,
    status: 'accepted' | 'rejected',
  ): Promise<LayoutRun> {
    assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM layout_suggestions WHERE id = ${suggestionId}::uuid FOR UPDATE`;
      const row = await tx.layoutRun.findFirst({
        where: { familyId: actor.familyId, suggestions: { some: { id: suggestionId } } },
        include: withSuggestions,
      });
      const suggestion = row?.suggestions.find(({ id }) => id === suggestionId);
      if (!row || !suggestion) throw new NotFoundException('Not found.');
      if (suggestion.status === status) return this.toRun(tx, row);
      if (await this.isOutdated(tx, row)) {
        throw new ConflictException('The messages changed after these suggestions were made.');
      }
      if (status === 'accepted') await this.assertStillQuotes(tx, row, suggestion.proposal);
      await tx.layoutSuggestion.update({
        where: { id: suggestionId },
        data: { status, decidedBy: actor.userId, decidedAt: new Date() },
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: `layout_suggestion.${status}`,
        resourceType: 'layout_suggestion',
        resourceId: suggestionId,
        metadata: { kind: suggestion.kind },
      });
      const changed = await tx.layoutRun.findUniqueOrThrow({
        where: { id: row.id },
        include: withSuggestions,
      });
      return this.toRun(tx, changed);
    });
  }

  /** A translation can have been rewritten or taken back since the headline was quoted from it. */
  private async assertStillQuotes(
    tx: Prisma.TransactionClient,
    run: RunRow,
    stored: Prisma.JsonValue,
  ): Promise<void> {
    const proposal = layoutProposalSchema.parse(stored);
    if (proposal.kind !== 'headline') return;
    const { body, sourceLocale, messageTranslations } = await tx.message.findUniqueOrThrow({
      where: { id: proposal.messageId },
      select: {
        body: true,
        sourceLocale: true,
        messageTranslations: {
          where: { locale: run.locale, reviewStatus: 'approved' },
          select: { translatedBody: true },
        },
      },
    });
    const texts = sameLanguage(sourceLocale, run.locale)
      ? [body]
      : messageTranslations.map(({ translatedBody }) => translatedBody ?? '');
    if (!texts.some((text) => isQuote(proposal.text, text))) {
      throw new ConflictException('These words are no longer in the message.');
    }
  }

  /** A recipient of the family itself, or a resident the family agreed to write to. */
  private async findRecipient({ familyId }: FamilyAccess, id: string) {
    const recipient = await this.database.recipient.findFirst({
      where: {
        id,
        status: { not: 'archived' },
        OR: [{ familyId }, { residentFamilyLinks: { some: { familyId, status: 'active' } } }],
      },
      select: { preferredLocale: true },
    });
    if (!recipient) throw new NotFoundException('Not found.');
    return recipient;
  }

  /** Oldest first. A day starts when it starts for the family. */
  private messagesIn(
    database: Prisma.TransactionClient,
    familyId: string,
    { periodStart, periodEnd }: { periodStart: Date; periodEnd: Date },
  ): Promise<{ id: string; updated_at: Date }[]> {
    return database.$queryRaw`
      SELECT m.id, m.updated_at
      FROM messages m JOIN families f ON f.id = m.family_id
      WHERE m.family_id = ${familyId}::uuid AND m.status = 'submitted'
        AND m.submitted_at >= (${toDay(periodStart)}::date::timestamp AT TIME ZONE f.timezone)
        AND m.submitted_at < ((${toDay(periodEnd)}::date + 1)::timestamp AT TIME ZONE f.timezone)
      ORDER BY m.submitted_at, m.id
      LIMIT ${maxMessages + 1}`;
  }

  private async isOutdated(database: Prisma.TransactionClient, run: RunRow): Promise<boolean> {
    const current = await this.messagesIn(database, run.familyId, run);
    return (
      current.length !== run.messageIds.length ||
      current.some(
        ({ id, updated_at }, index) => id !== run.messageIds[index] || updated_at > run.createdAt,
      )
    );
  }

  private async toRun(database: Prisma.TransactionClient, run: RunRow): Promise<LayoutRun> {
    return {
      id: run.id,
      recipientId: run.recipientId,
      periodStart: toDay(run.periodStart),
      periodEnd: toDay(run.periodEnd),
      locale: run.locale,
      status: run.status as LayoutRun['status'],
      failure: run.failure as LayoutRun['failure'],
      outdated: await this.isOutdated(database, run),
      provider: run.provider,
      messageIds: run.messageIds,
      suggestions: run.suggestions.map(({ id, status, decidedAt, proposal }) => ({
        id,
        status: status as LayoutRun['suggestions'][number]['status'],
        decidedAt: decidedAt?.toISOString() ?? null,
        proposal: layoutProposalSchema.parse(proposal),
      })),
      createdAt: run.createdAt.toISOString(),
      completedAt: run.completedAt?.toISOString() ?? null,
    };
  }
}
