import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@fgos/database';
import {
  addDays,
  celebrationsBetween,
  closingOf,
  type PublicationType,
  sameLanguage,
  todayIn,
} from '@fgos/domain';
import {
  type ContentBirthday,
  type ContentMessage,
  type ContentPublisher,
  type ContentSnapshot,
  contentSnapshotSchema,
} from '@fgos/publication';
import { LayoutService } from '../assistance/layout.service.js';
import { type CompanyEnv, companyOf } from '../common/company.js';
import { messagesInPeriod } from '../content/messages-in-period.js';
import { ENV } from '../infrastructure.js';

const maxMessages: Record<PublicationType, number> = {
  gazette: 200,
  special: 200,
  yearbook: 1_000,
};

/** How far a gazette looks ahead for birthdays. */
const DAYS_AHEAD = 31;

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
  arrangements: ContentSnapshot['choices']['arrangements'];
}

const toDay = (date: Date) => date.toISOString().slice(0, 10);

/** Of the first gazette after this one that is still open. */
function nextClosing(
  { publicationType, periodEnd }: EditionPlan,
  { closingDay, timezone }: { closingDay: number | null; timezone: string },
): string | null {
  if (closingDay === null || publicationType === 'yearbook') return null;
  const [today, after] = [todayIn(timezone), addDays(toDay(periodEnd), 1)];
  return closingOf(closingDay, today > after ? today : after).closesOn;
}

/** Copies what the family wrote into a snapshot. From then on the edition needs nothing else. */
@Injectable()
export class EditionComposer {
  constructor(
    @Inject(LayoutService) private readonly layouts: LayoutService,
    @Inject(ENV) private readonly env: CompanyEnv,
  ) {}

  async freeze(tx: Prisma.TransactionClient, plan: EditionPlan): Promise<ContentSnapshot> {
    const { familyId, publicationType, locale } = plan;
    const max = maxMessages[publicationType];
    const found = await messagesInPeriod(tx, familyId, plan, max + 1);
    if (found.length === 0) throw new ConflictException('There are no messages in this period.');
    if (found.length > max) throw new ConflictException(`A period holds at most ${max} messages.`);

    const family = await tx.family.findUniqueOrThrow({
      where: { id: familyId },
      select: { name: true, closingDay: true, timezone: true },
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
      birthdays: await this.birthdays(tx, plan),
      nextClosing: nextClosing(plan, family),
      publisher: this.publisher(),
      choices: await this.choices(tx, plan, messages),
    });
  }

  /** A way to reach us without a name and an address is for the website, not for paper. */
  private publisher(): ContentPublisher | null {
    const { name, address, phone, email } = companyOf(this.env);
    return name && address ? { name, address, phone, email } : null;
  }

  /** Those of the period, and for a gazette also of the month after it: it is read in that month. */
  private async birthdays(
    tx: Prisma.TransactionClient,
    { familyId, publicationType, periodStart, periodEnd }: EditionPlan,
  ): Promise<ContentBirthday[]> {
    const rows = await tx.birthday.findMany({
      where: { familyId },
      select: { name: true, day: true, month: true, year: true },
    });
    const last = toDay(periodEnd);
    const until = publicationType === 'yearbook' ? last : addDays(last, DAYS_AHEAD);
    return rows
      .flatMap(({ name, ...born }) =>
        celebrationsBetween(born, toDay(periodStart), until).map((day) => ({ name, ...day })),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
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
      arrangements: plan.arrangements,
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
