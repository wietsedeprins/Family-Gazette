import {
  addMonths,
  canPaymentBecome,
  type Entitlements,
  findPlan,
  isLive,
  liveSubscriptionStatuses,
  nextAttempt,
  type PaymentPurpose,
  type PaymentStatus,
  type Plan,
  type PlanCatalogue,
  renews,
  type SubscriptionInterval,
  unusedCredit,
  vatInside,
} from '@fgos/domain';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

type Transaction = Prisma.TransactionClient;
type PaymentRow = Prisma.PaymentGetPayload<object>;
type SubscriptionRow = Prisma.SubscriptionGetPayload<object>;

/** Everything about the money of one family waits for each other here. */
export const lockBilling = (tx: Transaction, familyId: string) =>
  tx.$queryRaw`SELECT 1 FROM families WHERE id = ${familyId}::uuid FOR UPDATE`;

/** At most one; an index guarantees it. It can have ended by itself: ask `isLive`. */
export const findLiveSubscription = (
  tx: Transaction,
  familyId: string,
): Promise<SubscriptionRow | null> =>
  tx.subscription.findFirst({
    where: { familyId, status: { in: [...liveSubscriptionStatuses] } },
  });

/** What a family can do now. */
export async function entitlementsOf(
  tx: Transaction,
  catalogue: PlanCatalogue,
  familyId: string,
  now = new Date(),
): Promise<Entitlements> {
  const subscription = await findLiveSubscription(tx, familyId);
  const live = subscription && isLive(subscription, now);
  // A plan that is no longer in the list gives nothing extra. Keep old plans in it.
  return (live && findPlan(catalogue, subscription.planCode)?.entitlements) || catalogue.free;
}

/** Closes a subscription, so that the family can have another one. */
export const endSubscription = (
  tx: Transaction,
  id: string,
  status: 'cancelled' | 'expired',
  now: Date,
) =>
  tx.subscription.update({
    where: { id },
    data: {
      status,
      endedAt: now,
      pastDueSince: null,
      nextAttemptAt: null,
      nextPlanCode: null,
      nextInterval: null,
      updatedAt: now,
    },
  });

/** What the payment company says about a payment. */
export interface PaymentReport {
  status: PaymentStatus;
  amountMinor: number;
  currency: string;
  providerCustomerId: string | null;
}

/** The payment company talks about another amount than we asked. Nothing is changed then. */
export class PaymentMismatch extends Error {
  override name = 'PaymentMismatch';
}

/** Starts the key of a payment that we ask for without the person. */
export const OWN_RENEWAL = 'renewal/';

/** What every payment stores. The plan and the VAT stay as they were on this day. */
export const paymentData = (
  { currency, vat }: PlanCatalogue,
  payment: {
    plan: Plan;
    interval: SubscriptionInterval;
    months: number;
    purpose: PaymentPurpose;
    amountMinor: number;
    creditMinor?: number;
  },
) => ({
  status: 'pending',
  purpose: payment.purpose,
  planCode: payment.plan.code,
  planName: payment.plan.name,
  billingInterval: payment.interval,
  months: payment.months,
  amountMinor: payment.amountMinor,
  creditMinor: payment.creditMinor ?? 0,
  currency,
  vatCountry: vat.country,
  vatRateBasisPoints: vat.rateBasisPoints,
  vatMinor: vatInside(payment.amountMinor, vat.rateBasisPoints),
});

/** Asks the payment company how a payment is and writes it down. Undefined when it has no idea. */
export async function refreshPayment(
  database: PrismaClient,
  source: {
    getPayment(
      providerPaymentId: string,
    ): Promise<(PaymentReport & { reference: string | null }) | undefined>;
  },
  payment: { id: string; providerPaymentId: string },
  options: { catalogue: PlanCatalogue; now?: Date },
): Promise<boolean | undefined> {
  const report = await source.getPayment(payment.providerPaymentId);
  if (!report) return undefined;
  if (report.reference !== payment.id) {
    throw new PaymentMismatch('The payment company reports another payment.');
  }
  return database.$transaction((tx) => settlePayment(tx, payment.id, report, options));
}

async function nextReceiptNumber(tx: Transaction, now: Date): Promise<string> {
  const year = now.getUTCFullYear();
  const [row] = await tx.$queryRaw<{ last_number: number }[]>`
    INSERT INTO receipt_counters (year, last_number) VALUES (${year}, 1)
    ON CONFLICT (year) DO UPDATE SET last_number = receipt_counters.last_number + 1
    RETURNING last_number`;
  return `${year}-${String(row?.last_number).padStart(6, '0')}`;
}

/**
 * Writes down what happened with a payment and lets the subscription or the present follow. Every
 * piece of news goes through here. The same news twice does nothing the second time.
 */
export async function settlePayment(
  tx: Transaction,
  paymentId: string,
  report: PaymentReport,
  { catalogue, now = new Date() }: { catalogue: PlanCatalogue; now?: Date },
): Promise<boolean> {
  const found = await tx.payment.findUnique({
    where: { id: paymentId },
    select: { familyId: true },
  });
  if (!found) return false;
  // Always the family before the payment, so that two of these never wait for each other.
  if (found.familyId) await lockBilling(tx, found.familyId);
  await tx.$queryRaw`SELECT 1 FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
  const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
  const { amountMinor, currency } = payment;
  if (report.amountMinor !== amountMinor || report.currency !== currency) {
    throw new PaymentMismatch('The payment company reports another amount.');
  }
  // The database's check constraint guarantees this union.
  const from = payment.status as PaymentStatus;
  if (!canPaymentBecome(from, report.status)) {
    // Paid and paid back before we heard of either.
    const both = report.status === 'refunded' && from !== 'refunded';
    if (!both) return false;
  }
  if (report.status === 'refunded' && from !== 'paid') {
    await settlePayment(tx, paymentId, { ...report, status: 'paid' }, { catalogue, now });
    return settlePayment(tx, paymentId, report, { catalogue, now });
  }
  const providerCustomerId = report.providerCustomerId ?? payment.providerCustomerId;
  await tx.payment.update({
    where: { id: paymentId },
    data: {
      status: report.status,
      providerCustomerId,
      updatedAt: now,
      ...(report.status === 'paid' && {
        paidAt: now,
        receiptNumber: await nextReceiptNumber(tx, now),
      }),
      ...(report.status === 'refunded' && { refundedAt: now }),
    },
  });

  if (payment.giftId) {
    await settleGift(tx, payment.giftId, report.status, catalogue, now);
  } else if (report.status === 'paid') {
    await startPeriod(tx, { ...payment, providerCustomerId }, now);
  } else if (report.status === 'failed' || report.status === 'cancelled') {
    if (payment.purpose === 'renewal') await missPayment(tx, payment, now);
  } else if (report.status === 'refunded' && payment.subscriptionId) {
    // Whoever withdrew has the subscription of before, and that one goes on.
    if (await tx.withdrawal.count({ where: { paymentId, byHand: false } })) return true;
    // What a person gave back is not charged again a month later.
    await tx.subscription.updateMany({
      where: { id: payment.subscriptionId, status: { in: [...liveSubscriptionStatuses] } },
      data: { cancelAtPeriodEnd: true, updatedAt: now },
    });
  }
  return true;
}

async function settleGift(
  tx: Transaction,
  giftId: string,
  status: PaymentStatus,
  catalogue: PlanCatalogue,
  now: Date,
): Promise<void> {
  if (status === 'paid') {
    await tx.giftSubscription.updateMany({
      where: { id: giftId, status: 'pending' },
      data: {
        status: 'active',
        expiresAt: addMonths(now, catalogue.giftValidMonths),
        updatedAt: now,
      },
    });
  } else if (status === 'refunded') {
    await tx.giftSubscription.updateMany({
      where: { id: giftId, status: 'active' },
      data: { status: 'void', updatedAt: now },
    });
  }
}

const settled = {
  status: 'active',
  pastDueSince: null,
  failedAttempts: 0,
  nextAttemptAt: null,
  pastDueMailedAt: null,
} as const;

interface PaidPeriod {
  familyId: string | null;
  tenantId: string | null;
  planCode: string;
  billingInterval: string;
  months: number;
  amountMinor: number;
  creditMinor: number;
  currency: string;
  purpose: string;
  provider: string;
  providerCustomerId: string | null;
  payerUserId: string | null;
}

/** Gives the family the time that was paid for. */
async function startPeriod(tx: Transaction, payment: PaymentRow, now: Date): Promise<void> {
  const added = await addPeriod(tx, payment, now);
  if (!added) return;
  const { subscriptionId, replaced } = added;
  await tx.payment.update({
    where: { id: payment.id },
    data: { subscriptionId, ...(replaced && { replaced }) },
  });
}

/** A subscription as it was before a payment. Kept with the payment, for when it is undone. */
export interface ReplacedPeriod {
  planCode: string;
  billingInterval: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  anchorDay: number;
  periodAmountMinor: number;
  /** Whether it would have been charged again, to the same person. */
  renews: boolean;
}

/** Also used for a present, which is a period that somebody else paid. */
export async function addPeriod(
  tx: Transaction,
  paid: PaidPeriod,
  now: Date,
): Promise<{ subscriptionId: string; replaced?: Prisma.InputJsonObject } | undefined> {
  const { familyId, tenantId, planCode, billingInterval, months, currency } = paid;
  // The family is gone. The payment stays, and a person has to give the money back.
  if (!familyId || !tenantId) return undefined;
  const found = await findLiveSubscription(tx, familyId);
  const current = found && isLive(found, now) ? found : null;
  if (found && !current) await endSubscription(tx, found.id, 'expired', now);

  const payer = {
    provider: paid.provider,
    providerCustomerId: paid.providerCustomerId,
    paidBy: paid.payerUserId,
  };
  const fresh = {
    ...settled,
    planCode,
    billingInterval,
    currency,
    currentPeriodStart: now,
    currentPeriodEnd: addMonths(now, months),
    anchorDay: now.getUTCDate(),
    cancelAtPeriodEnd: false,
    nextPlanCode: null,
    nextInterval: null,
    updatedAt: now,
  };
  if (!current) {
    const row = await tx.subscription.create({
      data: {
        ...fresh,
        ...payer,
        familyId,
        tenantId,
        createdAt: now,
        periodAmountMinor: paid.amountMinor + paid.creditMinor,
      },
      select: { id: true },
    });
    return { subscriptionId: row.id };
  }

  const { id } = current;
  const replaced = {
    planCode: current.planCode,
    billingInterval: current.billingInterval,
    currentPeriodStart: current.currentPeriodStart.toISOString(),
    currentPeriodEnd: current.currentPeriodEnd.toISOString(),
    anchorDay: current.anchorDay,
    periodAmountMinor: current.periodAmountMinor,
    renews: renews(current) && (!paid.payerUserId || paid.payerUserId === current.paidBy),
  } satisfies ReplacedPeriod;
  const renewal = paid.purpose === 'renewal';
  // Two open pages can both be paid. The second change is then more of the same plan.
  const changed = paid.purpose !== 'change' || current.billingInterval === billingInterval;
  const samePlan = current.planCode === planCode && changed;
  if (!renewal && !samePlan) {
    // What was left is in the credit of this payment, or is added when nobody counted it.
    const credit = paid.purpose === 'change' ? paid.creditMinor : unusedCredit(current, now);
    await tx.subscription.update({
      where: { id },
      data: { ...fresh, ...payer, periodAmountMinor: paid.amountMinor + credit },
    });
    return { subscriptionId: id, replaced };
  }

  const currentPeriodEnd = addMonths(current.currentPeriodEnd, months, current.anchorDay);
  // A renewal follows the old period. Anything else is added to what is still left.
  const ended = current.currentPeriodEnd <= now || renewal;
  await tx.subscription.update({
    where: { id },
    data: {
      ...settled,
      planCode,
      // A present that is added to a subscription does not stop that subscription.
      ...(billingInterval !== 'once' && { ...payer, billingInterval }),
      ...(renewal
        ? { nextPlanCode: null, nextInterval: null }
        : billingInterval !== 'once' && {
            cancelAtPeriodEnd: false,
            nextPlanCode: null,
            nextInterval: null,
          }),
      currentPeriodEnd,
      currentPeriodStart: ended ? current.currentPeriodEnd : current.currentPeriodStart,
      periodAmountMinor: (ended ? 0 : current.periodAmountMinor) + paid.amountMinor,
      updatedAt: now,
    },
  });
  return { subscriptionId: id, replaced };
}

/** The family keeps everything for a while, and we try again. */
async function missPayment(tx: Transaction, payment: PaymentRow, now: Date): Promise<void> {
  const { subscriptionId, renewsFrom } = payment;
  const row = subscriptionId
    ? await tx.subscription.findUnique({ where: { id: subscriptionId } })
    : null;
  // Somebody paid in the meantime, or it ended.
  const due = row && renewsFrom && row.currentPeriodEnd.getTime() === renewsFrom.getTime();
  if (!due || !(liveSubscriptionStatuses as readonly string[]).includes(row.status)) return;
  // A page that somebody opened and left says nothing about the next attempt of our own.
  if (!payment.idempotencyKey.startsWith(OWN_RENEWAL)) return;
  const pastDueSince = row.pastDueSince ?? now;
  const failedAttempts = row.failedAttempts + 1;
  await tx.subscription.update({
    where: { id: row.id },
    data: {
      status: 'past_due',
      pastDueSince,
      failedAttempts,
      nextAttemptAt: nextAttempt(pastDueSince, failedAttempts),
      updatedAt: now,
    },
  });
}
