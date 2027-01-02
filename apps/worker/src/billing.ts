import {
  endSubscription,
  lockBilling,
  OWN_RENEWAL,
  paymentData,
  type PrismaClient,
  refreshPayment,
  settlePayment,
} from '@fgos/database';
import {
  type BillingInterval,
  findPlan,
  graceDays,
  graceEnd,
  liveSubscriptionStatuses,
  monthsIn,
  type PaymentProviderCode,
  type PlanCatalogue,
  priceOf,
  renews,
} from '@fgos/domain';
import {
  type EmailProvider,
  giftCodeFor,
  letter,
  PaymentRejected,
  type PaymentProviders,
} from '@fgos/integrations';

export interface BillingServices {
  database: PrismaClient;
  providers: PaymentProviders;
  catalogue: PlanCatalogue;
  email: EmailProvider;
  appUrl: string;
  giftCodeSecret: string;
  /** Our own mailbox, for what a person has to do. */
  office: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const BATCH = 50;

const live = { in: [...liveSubscriptionStatuses] };
export const page = ({ appUrl }: BillingServices, path: string) =>
  `${appUrl.replace(/\/$/, '')}/${path}`;

export const providerOf = ({ providers }: BillingServices, code: string) => {
  const provider = providers.get(code as PaymentProviderCode);
  if (!provider) throw new Error(`The payment company ${code} is not configured.`);
  return provider;
};

/** One that goes wrong must not stop the others. The first error is told at the end. */
export async function each<T>(rows: T[], run: (row: T) => Promise<unknown>): Promise<void> {
  let failure: unknown;
  for (const row of rows) {
    await run(row).catch((error: unknown) => {
      failure ??= error;
    });
  }
  if (failure) throw failure;
}

/**
 * Writes down a payment for every period that ended, and for every attempt that is due again. The
 * key holds the period and the attempt, so no number of workers can charge anybody twice.
 */
export async function planRenewals(services: BillingServices, now = new Date()): Promise<void> {
  const { database, catalogue } = services;
  const due = await database.subscription.findMany({
    where: {
      cancelAtPeriodEnd: false,
      providerCustomerId: { not: null },
      familyId: { not: null },
      OR: [
        { status: { in: ['trialing', 'active'] }, currentPeriodEnd: { lte: now } },
        { status: 'past_due', nextAttemptAt: { lte: now } },
      ],
      payments: { none: { status: { in: ['pending', 'authorized'] } } },
    },
    orderBy: { currentPeriodEnd: 'asc' },
    take: BATCH,
    select: { id: true, familyId: true },
  });
  await each(due, ({ id, familyId }) =>
    database.$transaction(async (tx) => {
      if (!familyId) return;
      await lockBilling(tx, familyId);
      const row = await tx.subscription.findUniqueOrThrow({ where: { id } });
      const attempt = row.status === 'past_due' ? row.nextAttemptAt : row.currentPeriodEnd;
      const isDue = attempt !== null && attempt <= now && renews(row);
      if (!isDue || !(liveSubscriptionStatuses as readonly string[]).includes(row.status)) return;
      const busy = await tx.payment.count({
        where: { subscriptionId: id, status: { in: ['pending', 'authorized'] } },
      });
      if (busy > 0) return;
      const plan = findPlan(catalogue, row.nextPlanCode ?? row.planCode);
      const { status } = await tx.family.findUniqueOrThrow({ where: { id: familyId } });
      if (!plan || status === 'archived') {
        // Nobody can say what it costs, or nobody uses it any more. So it ends.
        await tx.subscription.update({ where: { id }, data: { cancelAtPeriodEnd: true } });
        return;
      }
      const interval = (row.nextInterval ?? row.billingInterval) as BillingInterval;
      await tx.payment.create({
        data: {
          ...paymentData(catalogue, {
            plan,
            interval,
            months: monthsIn(interval),
            purpose: 'renewal',
            amountMinor: priceOf(plan, interval),
          }),
          createdAt: now,
          familyId,
          tenantId: row.tenantId,
          subscriptionId: id,
          payerUserId: row.paidBy,
          providerCustomerId: row.providerCustomerId,
          provider: row.provider,
          renewsFrom: row.currentPeriodEnd,
          idempotencyKey: `${OWN_RENEWAL}${id}/${row.currentPeriodEnd.toISOString()}/${row.failedAttempts}`,
        },
      });
    }),
  );
}

/** Hands those payments over. Safe to repeat: the company knows our id for it. */
export async function submitRenewals(services: BillingServices, now = new Date()): Promise<void> {
  const { database, catalogue } = services;
  const waiting = await database.payment.findMany({
    where: {
      status: 'pending',
      providerPaymentId: null,
      createdAt: { lte: now },
      idempotencyKey: { startsWith: OWN_RENEWAL },
    },
    orderBy: { createdAt: 'asc' },
    take: BATCH,
  });
  await each(waiting, async (payment) => {
    const { id, amountMinor, currency, providerCustomerId } = payment;
    const period = payment.billingInterval === 'year' ? 'per jaar' : 'per maand';
    try {
      if (!providerCustomerId) throw new PaymentRejected('Nobody agreed to this.');
      const { providerPaymentId } = await providerOf(services, payment.provider).charge({
        reference: id,
        amountMinor,
        currency,
        description: `Family Gazette ${payment.planName}, ${period}`,
        providerCustomerId,
      });
      await database.payment.update({ where: { id }, data: { providerPaymentId } });
    } catch (error) {
      if (!(error instanceof PaymentRejected)) throw error;
      const report = { status: 'failed', amountMinor, currency, providerCustomerId } as const;
      await database.$transaction((tx) => settlePayment(tx, id, report, { catalogue, now }));
    }
  });
}

/** Asks about everything that is open, so nothing depends on a message that may never come. */
export async function followPayments(services: BillingServices, now = new Date()): Promise<void> {
  const { database, catalogue } = services;
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const open = await database.payment.findMany({
    where: {
      status: { in: ['pending', 'authorized'] },
      providerPaymentId: { not: null },
      createdAt: { lte: now },
      OR: [
        { checkedAt: null },
        { createdAt: { gt: ago(HOUR) }, checkedAt: { lte: ago(MINUTE / 2) } },
        // A direct debit takes days.
        { checkedAt: { lte: ago(HOUR / 2) } },
      ],
    },
    orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
    take: BATCH,
  });
  await each(open, async (payment) => {
    const { id, providerPaymentId, amountMinor, currency, providerCustomerId } = payment;
    await database.payment.update({ where: { id }, data: { checkedAt: now } });
    if (!providerPaymentId) return;
    const provider = providerOf(services, payment.provider);
    const known = await refreshPayment(
      database,
      provider,
      { id, providerPaymentId },
      { catalogue, now },
    );
    if (known === undefined && payment.createdAt < ago(DAY)) {
      const report = { status: 'cancelled', amountMinor, currency, providerCustomerId } as const;
      await database.$transaction((tx) => settlePayment(tx, id, report, { catalogue, now }));
    }
  });
}

/** Payments for which the company never gave a page. Nobody can pay those any more. */
export async function closeEmptyPayments(
  { database, catalogue }: BillingServices,
  now = new Date(),
): Promise<void> {
  const empty = await database.payment.findMany({
    where: {
      status: 'pending',
      providerPaymentId: null,
      createdAt: { lt: new Date(now.getTime() - HOUR) },
      NOT: { idempotencyKey: { startsWith: OWN_RENEWAL } },
    },
    take: BATCH,
  });
  await each(empty, ({ id, amountMinor, currency, providerCustomerId }) => {
    const report = { status: 'cancelled', amountMinor, currency, providerCustomerId } as const;
    return database.$transaction((tx) => settlePayment(tx, id, report, { catalogue, now }));
  });
}

/** What was cancelled or given ends on its last day, and what nobody pays after two weeks. */
export async function endSubscriptions(
  { database }: BillingServices,
  now = new Date(),
): Promise<void> {
  const graceStart = new Date(now.getTime() - graceDays * DAY);
  const over = await database.subscription.findMany({
    where: {
      status: live,
      familyId: { not: null },
      OR: [
        {
          currentPeriodEnd: { lte: now },
          OR: [{ cancelAtPeriodEnd: true }, { providerCustomerId: null }],
        },
        { pastDueSince: { lte: graceStart } },
      ],
    },
    take: BATCH,
    select: { id: true, familyId: true },
  });
  await each(over, ({ id, familyId }) =>
    database.$transaction(async (tx) => {
      if (!familyId) return;
      await lockBilling(tx, familyId);
      const row = await tx.subscription.findFirst({ where: { id, status: live } });
      if (!row) return;
      const done = !renews(row) && row.currentPeriodEnd <= now;
      const unpaid = row.pastDueSince !== null && graceEnd(row.pastDueSince) <= now;
      if (!done && !unpaid) return;
      await endSubscription(tx, id, row.cancelAtPeriodEnd ? 'cancelled' : 'expired', now);
    }),
  );
}

/** Mails the code of a present to who gets it, when the buyer asked for that. */
export async function sendGifts(services: BillingServices, now = new Date()): Promise<void> {
  const { database, email, catalogue, giftCodeSecret } = services;
  const gifts = await database.giftSubscription.findMany({
    where: {
      status: 'active',
      delivery: 'email',
      mailedAt: null,
      // An address that refuses mail is not tried for ever. The buyer still has the code.
      updatedAt: { gt: new Date(now.getTime() - DAY), lte: now },
    },
    take: BATCH,
  });
  for (const gift of gifts) {
    const { id, recipientEmail, senderName, recipientName, giftMessage, months } = gift;
    // Whoever writes this down first is the one that sends it.
    const { count } = await database.giftSubscription.updateMany({
      where: { id, mailedAt: null, status: 'active' },
      data: { mailedAt: now },
    });
    if (count === 0 || !recipientEmail) continue;
    const code = giftCodeFor(id, giftCodeSecret);
    const plan = findPlan(catalogue, gift.planCode)?.name ?? gift.planCode;
    const words = giftMessage ? ` ${senderName} schrijft: “${giftMessage}”` : '';
    try {
      await email.send(
        letter({
          to: recipientEmail,
          subject: `${senderName} geeft je een zakje nieuws`,
          heading: `Een cadeau voor ${recipientName}`,
          intro: `Je krijgt ${months} maanden Family Gazette, met alles van “${plan}”.${words} Je code is ${code}.`,
          action: 'Pak het cadeau uit',
          // Behind the #, so the code never reaches the log of a server.
          link: page(services, `cadeau#${code}`),
          closing: 'De code werkt één keer. Deel hem met niemand anders.',
        }),
      );
    } catch {
      await database.giftSubscription.updateMany({ where: { id }, data: { mailedAt: null } });
    }
  }
}

const inBelgium = new Intl.DateTimeFormat('nl-BE', {
  dateStyle: 'long',
  timeZone: 'Europe/Brussels',
});

/** Tells who pays that it did not work, once for each time that it goes wrong. */
export async function sendPaymentNews(services: BillingServices, now = new Date()): Promise<void> {
  const { database, email } = services;
  const rows = await database.subscription.findMany({
    where: {
      status: 'past_due',
      pastDueMailedAt: null,
      pastDueSince: { gt: new Date(now.getTime() - DAY), lte: now },
      payer: { status: 'active' },
    },
    take: BATCH,
    select: {
      id: true,
      familyId: true,
      pastDueSince: true,
      payer: { select: { email: true } },
      families: { select: { name: true } },
    },
  });
  for (const { id, familyId, pastDueSince, payer, families } of rows) {
    const { count } = await database.subscription.updateMany({
      where: { id, status: 'past_due', pastDueMailedAt: null },
      data: { pastDueMailedAt: now },
    });
    if (count === 0 || !payer || !families || !pastDueSince) continue;
    const until = inBelgium.format(graceEnd(pastDueSince));
    try {
      await email.send(
        letter({
          to: payer.email,
          subject: 'De betaling voor je abonnement is niet gelukt',
          heading: 'De betaling is niet gelukt',
          intro: `We konden het abonnement van ${families.name} niet afrekenen. Tot ${until} blijft alles werken. We proberen het nog twee keer, en je kunt ook zelf betalen.`,
          action: 'Bekijk het abonnement',
          link: page(services, `families/${familyId}/abonnement`),
          closing: 'Je krijgt dit bericht omdat jij het abonnement betaalt.',
        }),
      );
    } catch {
      await database.subscription.updateMany({ where: { id }, data: { pastDueMailedAt: null } });
    }
  }
}
