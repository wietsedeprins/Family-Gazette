import { liveSubscriptionStatuses } from '@fgos/domain';
import type { Prisma } from '../generated/prisma/client.js';
import { endSubscription, lockBilling, type ReplacedPeriod } from './billing.js';

type Transaction = Prisma.TransactionClient;

/** What `addPeriod` wrote down. Undefined when there was nothing before. */
function readReplaced(value: Prisma.JsonValue): ReplacedPeriod | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { planCode, billingInterval, currentPeriodStart, currentPeriodEnd } = value;
  const { anchorDay, periodAmountMinor, renews } = value;
  const complete =
    typeof planCode === 'string' &&
    typeof billingInterval === 'string' &&
    typeof currentPeriodStart === 'string' &&
    typeof currentPeriodEnd === 'string' &&
    typeof anchorDay === 'number' &&
    typeof periodAmountMinor === 'number' &&
    typeof renews === 'boolean';
  if (!complete) throw new Error('A payment holds a period that cannot be read.');
  return {
    planCode,
    billingInterval,
    currentPeriodStart,
    currentPeriodEnd,
    anchorDay,
    periodAmountMinor,
    renews,
  };
}

/**
 * Takes away what a payment gave, as if it had never been there. Money is not touched. False when
 * more was built on top of it since, because then a person has to say what is left.
 */
export async function undoPayment(tx: Transaction, paymentId: string, now: Date): Promise<boolean> {
  const where = { where: { id: paymentId } };
  const seen = await tx.payment.findUniqueOrThrow({
    ...where,
    include: { giftSubscriptions: { include: { subscriptions: true } } },
  });
  // The family of a present is the one that unpacked it. Always the family before the rest.
  const familyId = seen.familyId ?? seen.giftSubscriptions?.subscriptions?.familyId;
  if (familyId) await lockBilling(tx, familyId);
  if (seen.giftId) {
    await tx.$queryRaw`SELECT 1 FROM gift_subscriptions WHERE id = ${seen.giftId}::uuid FOR UPDATE`;
  }
  const payment = await tx.payment.findUniqueOrThrow({
    ...where,
    include: { giftSubscriptions: true },
  });
  const gift = payment.giftSubscriptions;
  // Somebody unpacked it while we waited, so we did not hold the right family.
  if (gift && gift.status !== seen.giftSubscriptions?.status) return false;

  const subscriptionId = gift ? gift.subscriptionId : payment.subscriptionId;
  const since = gift ? gift.redeemedAt : payment.paidAt;
  const subscription = subscriptionId
    ? await tx.subscription.findFirst({
        where: { id: subscriptionId, status: { in: [...liveSubscriptionStatuses] } },
      })
    : null;
  if (subscription && since) {
    const later = {
      payments: await tx.payment.count({
        where: {
          id: { not: paymentId },
          subscriptionId: subscription.id,
          status: 'paid',
          paidAt: { gte: since },
        },
      }),
      gifts: await tx.giftSubscription.count({
        where: {
          ...(gift && { id: { not: gift.id } }),
          subscriptionId: subscription.id,
          status: 'redeemed',
          redeemedAt: { gte: since },
        },
      }),
    };
    if (later.payments + later.gifts > 0) return false;
    const before = readReplaced((gift ?? payment).replaced);
    // From before we kept what was replaced.
    if (!before && subscription.createdAt < since) return false;
    if (before) await putBack(tx, subscription, before, now);
    else await endSubscription(tx, subscription.id, 'cancelled', now);
  }
  if (gift) {
    await tx.giftSubscription.update({
      where: { id: gift.id },
      data: { status: 'void', redeemedAt: null, updatedAt: now },
    });
  }
  return true;
}

async function putBack(
  tx: Transaction,
  { id, cancelAtPeriodEnd }: { id: string; cancelAtPeriodEnd: boolean },
  { renews, currentPeriodStart, currentPeriodEnd, ...period }: ReplacedPeriod,
  now: Date,
): Promise<void> {
  const end = new Date(currentPeriodEnd);
  await tx.subscription.update({
    where: { id },
    data: {
      ...period,
      currentPeriodStart: new Date(currentPeriodStart),
      currentPeriodEnd: end,
      status: 'active',
      pastDueSince: null,
      failedAttempts: 0,
      nextAttemptAt: null,
      nextPlanCode: null,
      nextInterval: null,
      // Nobody is charged because of a withdrawal, so what would be due by now ends.
      cancelAtPeriodEnd: cancelAtPeriodEnd || !renews || end <= now,
      updatedAt: now,
    },
  });
}
