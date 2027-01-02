import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import { entitlementsOf, type Prisma } from '@fgos/database';
import { type Entitlements, publicationTypes, startOfMonth } from '@fgos/domain';
import { lockFamily } from '../families/family-member.service.js';
import { ENV } from '../infrastructure.js';

type PublicationKind = (typeof publicationTypes)[number];

/** A limit of the plan, not a mistake: a larger plan takes it away. */
export const planLimit = (message: string): HttpException =>
  new HttpException(message, HttpStatus.PAYMENT_REQUIRED);

interface Usage {
  recipients: number;
  messages: number;
  prints: number;
}

/**
 * What a family may still do. Each check locks the family first, so two requests at the same moment
 * cannot both take the last place. What exists already always stays when a plan gets smaller.
 */
@Injectable()
export class EntitlementService {
  constructor(@Inject(ENV) private readonly env: Pick<ApiEnv, 'catalogue'>) {}

  of(tx: Prisma.TransactionClient, familyId: string): Promise<Entitlements> {
    return entitlementsOf(tx, this.env.catalogue, familyId);
  }

  async usage(tx: Prisma.TransactionClient, familyId: string): Promise<Usage> {
    return {
      recipients: await this.countRecipients(tx, familyId),
      messages: await this.countMessages(tx, familyId),
      prints: await this.countPrints(tx, familyId),
    };
  }

  /** Residents that a care organization shares belong to that organization and do not count. */
  async assertRecipient(tx: Prisma.TransactionClient, familyId: string): Promise<void> {
    await lockFamily(tx, familyId);
    const { recipients } = await this.of(tx, familyId);
    if ((await this.countRecipients(tx, familyId)) < recipients) return;
    throw planLimit(`This plan holds at most ${recipients} recipients.`);
  }

  async assertMessage(tx: Prisma.TransactionClient, familyId: string): Promise<void> {
    await lockFamily(tx, familyId);
    const { messagesPerMonth } = await this.of(tx, familyId);
    if (messagesPerMonth === null) return;
    if ((await this.countMessages(tx, familyId)) < messagesPerMonth) return;
    throw planLimit(`This plan holds at most ${messagesPerMonth} messages a month.`);
  }

  async assertEdition(
    tx: Prisma.TransactionClient,
    familyId: string,
    { recipientId, publicationType }: { recipientId: string; publicationType: PublicationKind },
  ): Promise<void> {
    await lockFamily(tx, familyId);
    const { publicationTypes: allowed, gazettesPerMonth } = await this.of(tx, familyId);
    if (!allowed.includes(publicationType)) {
      throw planLimit('This plan does not have this kind of publication.');
    }
    // The cadence is about the gazette. A yearbook or a special is not in its way.
    if (publicationType !== 'gazette') return;
    // A correction is a next version of the same gazette, and does not count again.
    const [row] = await tx.$queryRaw<{ made: number }[]>`
      SELECT count(*)::int AS made FROM editions first
      WHERE first.family_id = ${familyId}::uuid AND first.recipient_id = ${recipientId}::uuid
        AND first.publication_type = 'gazette' AND first.version = 1
        AND first.created_at >= ${startOfMonth(new Date())}
        AND EXISTS (SELECT 1 FROM editions later
          WHERE later.series_id = first.series_id AND later.status <> 'cancelled')`;
    if ((row?.made ?? 0) < gazettesPerMonth) return;
    throw planLimit(`This plan makes at most ${gazettesPerMonth} gazettes a month for one person.`);
  }

  async assertPrint(tx: Prisma.TransactionClient, familyId: string, copies: number): Promise<void> {
    await lockFamily(tx, familyId);
    const { printsPerMonth } = await this.of(tx, familyId);
    if ((await this.countPrints(tx, familyId)) + copies <= printsPerMonth) return;
    throw planLimit(
      printsPerMonth === 0
        ? 'This plan is without gazettes on paper.'
        : `This plan prints at most ${printsPerMonth} copies a month.`,
    );
  }

  private countRecipients(tx: Prisma.TransactionClient, familyId: string): Promise<number> {
    return tx.recipient.count({ where: { familyId, status: { not: 'archived' } } });
  }

  /** Also what was deleted since, or the limit would mean nothing. */
  private countMessages(tx: Prisma.TransactionClient, familyId: string): Promise<number> {
    return tx.message.count({
      where: { familyId, submittedAt: { gte: startOfMonth(new Date()) } },
    });
  }

  private async countPrints(tx: Prisma.TransactionClient, familyId: string): Promise<number> {
    const { _sum } = await tx.printOrder.aggregate({
      where: {
        editions: { familyId },
        status: { not: 'cancelled' },
        createdAt: { gte: startOfMonth(new Date()) },
      },
      _sum: { copies: true },
    });
    return _sum.copies ?? 0;
  }
}
