import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type {
  PageQuery,
  Purchase,
  PurchasePage,
  Withdrawal,
  WithdrawalRequest,
} from '@fgos/contracts';
import { lockBilling, type Prisma, type PrismaClient, undoPayment } from '@fgos/database';
import {
  canWithdraw,
  findReceiptNumber,
  lastRefundDay,
  lastWithdrawalDay,
  type PaymentPurpose,
  startsWithdrawal,
  type SubscriptionInterval,
  todayIn,
} from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';

const SAME_PRESS_MS = 10 * 60_000;
const fields = { payment: { select: { amountMinor: true, currency: true } } } as const;
type WithdrawalRow = Prisma.WithdrawalGetPayload<{ include: typeof fields }>;

const toWithdrawal = ({ receivedAt, purchase, email, payment }: WithdrawalRow): Withdrawal => ({
  receivedAt: receivedAt.toISOString(),
  purchase,
  email,
  refund: payment && {
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    latestOn: lastRefundDay(receivedAt),
  },
});

/**
 * Withdrawing from a purchase. Whatever somebody sends is kept and confirmed, because sending it is
 * what counts. Finding the payment only decides who does the rest: the worker, or a person.
 */
@Injectable()
export class WithdrawalService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async withdraw(
    userId: string,
    request: WithdrawalRequest,
    now = new Date(),
  ): Promise<Withdrawal> {
    const found = await this.findPayment(userId, request, now);
    const row = await this.database.$transaction(async (tx) => {
      if (!found) return this.keepForPerson(tx, request, now);
      // The family before the payment, as everywhere.
      if (found.familyId) await lockBilling(tx, found.familyId);
      await tx.$queryRaw`SELECT 1 FROM payments WHERE id = ${found.id}::uuid FOR UPDATE`;
      const earlier = await tx.withdrawal.findUnique({
        where: { paymentId: found.id },
        include: fields,
      });
      // Pressed twice. The first time is the one that counts.
      if (earlier) return earlier;
      const undone = await undoPayment(tx, found.id, now);
      await recordAudit(tx, {
        ...(found.tenantId && { tenantId: found.tenantId }),
        actorUserId: userId,
        action: 'payment.withdrawn',
        resourceType: 'payment',
        resourceId: found.id,
        metadata: { undone: String(undone) },
      });
      return tx.withdrawal.create({
        data: { ...request, receivedAt: now, paymentId: found.id, byHand: !undone },
        include: fields,
      });
    });
    return toWithdrawal(row);
  }

  /** What this person paid, the newest first. Somebody else in the family paid their own. */
  async purchases(userId: string, query: PageQuery, now = new Date()): Promise<PurchasePage> {
    const mine = { payerUserId: userId, status: { in: ['paid', 'refunded'] } };
    const after = query.cursor
      ? await this.database.payment.findFirst({
          where: { id: query.cursor, ...mine },
          select: { createdAt: true },
        })
      : undefined;
    if (after === null) throw new BadRequestException('Invalid value for: cursor');
    const rows = await this.database.payment.findMany({
      where: {
        ...mine,
        ...(after &&
          query.cursor && {
            OR: [
              { createdAt: { lt: after.createdAt } },
              { createdAt: after.createdAt, id: { lt: query.cursor } },
            ],
          }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: {
        withdrawal: { select: { receivedAt: true } },
        families: { select: { name: true } },
        giftSubscriptions: { select: { recipientName: true } },
      },
    });
    return toPage(rows, query.limit, (row): Purchase => {
      // The database's check constraints guarantee these unions, and a paid payment has both.
      const purpose = row.purpose as PaymentPurpose;
      const paidAt = row.paidAt ?? row.createdAt;
      return {
        id: row.id,
        purpose,
        planName: row.planName,
        interval: row.billingInterval as SubscriptionInterval,
        months: row.months,
        amountMinor: row.amountMinor,
        currency: row.currency,
        receiptNumber: row.receiptNumber ?? '',
        forName: row.giftSubscriptions?.recipientName ?? row.families?.name ?? null,
        paidOn: todayIn('Europe/Brussels', paidAt),
        lastDay: startsWithdrawal(purpose) ? lastWithdrawalDay(paidAt) : null,
        canWithdraw:
          row.status === 'paid' && !row.withdrawal && canWithdraw({ purpose, paidAt }, now),
        withdrawnAt: row.withdrawal?.receivedAt.toISOString() ?? null,
      };
    });
  }

  /** Only among what this person paid: the numbers of receipts follow each other. */
  private async findPayment(userId: string, { purchase }: WithdrawalRequest, now: Date) {
    const receiptNumber = findReceiptNumber(purchase);
    if (!receiptNumber) return undefined;
    const payment = await this.database.payment.findFirst({
      where: { receiptNumber, payerUserId: userId },
      include: { withdrawal: { select: { id: true } } },
    });
    if (!payment?.paidAt) return undefined;
    if (payment.withdrawal) return payment;
    const inTime = canWithdraw(
      { purpose: payment.purpose as PaymentPurpose, paidAt: payment.paidAt },
      now,
    );
    return payment.status === 'paid' && inTime ? payment : undefined;
  }

  private async keepForPerson(
    tx: Prisma.TransactionClient,
    request: WithdrawalRequest,
    now: Date,
  ): Promise<WithdrawalRow> {
    const { email, purchase } = request;
    const earlier = await tx.withdrawal.findFirst({
      where: {
        email,
        purchase,
        paymentId: null,
        receivedAt: { gt: new Date(now.getTime() - SAME_PRESS_MS) },
      },
      include: fields,
    });
    return (
      earlier ??
      tx.withdrawal.create({ data: { ...request, receivedAt: now, byHand: true }, include: fields })
    );
  }
}
