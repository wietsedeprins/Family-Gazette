import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@fgos/database';
import { type PublicationType, sameLanguage } from '@fgos/domain';
import {
  type ContentMessage,
  type ContentSnapshot,
  contentSnapshotSchema,
} from '@fgos/publication';
import { LayoutService } from '../assistance/layout.service.js';
import { messagesInPeriod } from '../content/messages-in-period.js';

const maxMessages: Record<PublicationType, number> = {
  gazette: 200,
  special: 200,
  yearbook: 1_000,
};

const messageFields = {
  id: true,
  body: true,
  sourceLocale: true,
  messageType: true,
  users: { select: { displayName: true } },
  messageMedia: {
    where: { mediaAssets: { processingStatus: 'ready' } },
    orderBy: { sortOrder: 'asc' },
    select: { mediaAssets: { select: { id: true, width: true, height: true } } },
  },
} satisfies Prisma.MessageSelect;

export interface EditionPlan {
  familyId: string;
  recipientId: string;
  recipientName: string;
  publicationType: PublicationType;
  title: string | null;
  grouping: 'month' | 'topic';
  locale: string;
  periodStart: Date;
  periodEnd: Date;
}

const toDay = (date: Date) => date.toISOString().slice(0, 10);

/** Copies what the family wrote into a snapshot. From then on the edition needs nothing else. */
@Injectable()
export class EditionComposer {
  constructor(@Inject(LayoutService) private readonly layouts: LayoutService) {}

  async freeze(tx: Prisma.TransactionClient, plan: EditionPlan): Promise<ContentSnapshot> {
    const { familyId, publicationType, locale } = plan;
    const max = maxMessages[publicationType];
    const found = await messagesInPeriod(tx, familyId, plan, max + 1);
    if (found.length === 0) throw new ConflictException('There are no messages in this period.');
    if (found.length > max) throw new ConflictException(`A period holds at most ${max} messages.`);

    const family = await tx.family.findUniqueOrThrow({
      where: { id: familyId },
      select: { name: true },
    });
    const rows = await tx.message.findMany({
      where: { id: { in: found.map(({ id }) => id) } },
      select: {
        ...messageFields,
        // A translation nobody approved is never printed.
        messageTranslations: {
          where: { locale, reviewStatus: 'approved' },
          orderBy: { version: 'desc' },
          select: { translatedBody: true, sourceBody: true, sourceLocale: true },
        },
      },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const messages = found.flatMap(({ id, day }): ContentMessage[] => {
      const row = byId.get(id);
      if (!row) return [];
      const { body, sourceLocale } = row;
      const translated = sameLanguage(sourceLocale, locale)
        ? undefined
        : row.messageTranslations.find(
            (made) => made.sourceBody === body && made.sourceLocale === sourceLocale,
          )?.translatedBody;
      const original = { text: body, locale: sourceLocale };
      return [
        {
          id,
          authorName: row.users.displayName,
          // The database's check constraint guarantees this union.
          messageType: row.messageType as ContentMessage['messageType'],
          date: day,
          text: translated ?? body,
          textLocale: translated ? locale : sourceLocale,
          original: translated ? original : null,
          photos: row.messageMedia.flatMap(({ mediaAssets: { id: mediaId, width, height } }) =>
            width && height ? [{ mediaId, width, height }] : [],
          ),
        },
      ];
    });
    return contentSnapshotSchema.parse({
      schema: 1,
      publicationType,
      title: plan.title,
      locale,
      periodStart: toDay(plan.periodStart),
      periodEnd: toDay(plan.periodEnd),
      familyName: family.name,
      recipientName: plan.recipientName,
      grouping: plan.grouping,
      messages,
      choices: await this.choices(tx, plan, messages),
    });
  }

  private async choices(
    tx: Prisma.TransactionClient,
    plan: EditionPlan,
    messages: ContentMessage[],
  ): Promise<ContentSnapshot['choices']> {
    const accepted = await this.layouts.acceptedFor(tx, plan);
    const choices: ContentSnapshot['choices'] = {
      template: 'even',
      pages: null,
      headline: null,
      crops: [],
    };
    for (const proposal of accepted) {
      if (proposal.kind === 'template') choices.template = proposal.template;
      if (proposal.kind === 'grouping') choices.pages = proposal.pages;
      if (proposal.kind === 'headline') {
        const message = messages.find(({ id }) => id === proposal.messageId);
        // Its translation can have been approved again, with other words, since.
        const quotes = message?.text.replace(/\s+/g, ' ').includes(proposal.text);
        if (quotes) choices.headline = { messageId: proposal.messageId, text: proposal.text };
      }
      if (proposal.kind === 'crop') {
        const { mediaId, focusX, focusY } = proposal;
        choices.crops.push({ mediaId, focusX, focusY });
      }
    }
    return choices;
  }
}
