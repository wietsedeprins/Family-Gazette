import { dayText, formatMoney, momentText } from '@fgos/contracts';
import { refreshPayment } from '@fgos/database';
import { lastRefundDay } from '@fgos/domain';
import { letter, PaymentRejected, question } from '@fgos/integrations';
import { type BillingServices, each, page, providerOf } from './billing.js';

const MINUTE = 60_000;
const BATCH = 50;
const include = { payment: { select: { amountMinor: true, currency: true } } } as const;

/**
 * The proof that the law asks for: what was sent, and when. It is tried until it is gone, because
 * somebody needs it. Written down first, so two workers never send it twice.
 */
export async function acknowledgeWithdrawals(
  services: BillingServices,
  now = new Date(),
): Promise<void> {
  const { database, email } = services;
  const rows = await database.withdrawal.findMany({
    where: { acknowledgedAt: null, receivedAt: { lte: now } },
    orderBy: { receivedAt: 'asc' },
    take: BATCH,
    include,
  });
  await each(rows, async ({ id, receivedAt, payment, ...sent }) => {
    const { count } = await database.withdrawal.updateMany({
      where: { id, acknowledgedAt: null },
      data: { acknowledgedAt: now },
    });
    if (count === 0) return;
    const received = momentText(receivedAt.toISOString());
    const back = payment
      ? `${formatMoney(payment.amountMinor, payment.currency)}, ten laatste op ${dayText(lastRefundDay(receivedAt))}`
      : 'We zoeken je aankoop op en laten je snel weten hoe het verder gaat';
    try {
      await email.send(
        letter({
          to: sent.email,
          subject: 'Je herroeping is goed ontvangen',
          heading: 'Afgescheurd en klaar',
          intro: `We hebben je herroeping ontvangen op ${received}. Bewaar deze mail als bewijs.`,
          facts: [
            ['Naam', sent.name],
            ['E-mailadres', sent.email],
            ['Ik herroep de overeenkomst over deze aankoop', sent.purchase],
            ['Ontvangen', received],
            ['Terug naar jou', back],
          ],
          action: 'Stel ons een vraag',
          link: page(services, 'contact'),
          closing: 'Heb jij dit niet gevraagd? Laat het ons dan meteen weten.',
        }),
      );
    } catch (error) {
      await database.withdrawal.updateMany({ where: { id }, data: { acknowledgedAt: null } });
      throw error;
    }
  });
}

/** Gives the money back, and looks until the payment company says that it is done. */
export async function refundWithdrawals(
  services: BillingServices,
  now = new Date(),
): Promise<void> {
  const { database, catalogue } = services;
  const rows = await database.withdrawal.findMany({
    where: {
      byHand: false,
      receivedAt: { lte: now },
      payment: { status: 'paid' },
      OR: [
        { refundAskedAt: null },
        { payment: { checkedAt: { lte: new Date(now.getTime() - 30 * MINUTE) } } },
      ],
    },
    orderBy: { receivedAt: 'asc' },
    take: BATCH,
    include: { payment: true },
  });
  await each(rows, async ({ id, refundAskedAt, payment }) => {
    if (!payment) return;
    const { providerPaymentId, amountMinor, currency } = payment;
    const byHand = () => database.withdrawal.update({ where: { id }, data: { byHand: true } });
    if (!providerPaymentId) {
      await byHand();
      return;
    }
    const provider = providerOf(services, payment.provider);
    let refused = false;
    if (!refundAskedAt) {
      try {
        await provider.refund({
          reference: id,
          providerPaymentId,
          amountMinor,
          currency,
          description: `Herroeping ${payment.receiptNumber}`,
        });
        await database.withdrawal.update({ where: { id }, data: { refundAskedAt: now } });
      } catch (error) {
        if (!(error instanceof PaymentRejected)) throw error;
        refused = true;
      }
    }
    await database.payment.update({ where: { id: payment.id }, data: { checkedAt: now } });
    const known = { id: payment.id, providerPaymentId };
    await refreshPayment(database, provider, known, { catalogue, now });
    if (!refused) return;
    // It can be refused because somebody gave it back already.
    const { status } = await database.payment.findUniqueOrThrow({ where: { id: payment.id } });
    if (status !== 'refunded') await byHand();
  });
}

/** Tells our own mailbox about what a person has to look up or pay back. */
export async function handOverWithdrawals(
  services: BillingServices,
  now = new Date(),
): Promise<void> {
  const { database, email, office } = services;
  const rows = await database.withdrawal.findMany({
    where: { byHand: true, reviewMailedAt: null, receivedAt: { lte: now } },
    orderBy: { receivedAt: 'asc' },
    take: BATCH,
    include: { payment: { select: { receiptNumber: true } } },
  });
  await each(rows, async ({ id, receivedAt, name, purchase, payment, ...sent }) => {
    const { count } = await database.withdrawal.updateMany({
      where: { id, reviewMailedAt: null },
      data: { reviewMailedAt: now },
    });
    if (count === 0) return;
    const found = payment
      ? `Het gaat over betaling ${payment.receiptNumber}. Betaal die terug bij de betaalpartner en kijk het abonnement na.`
      : 'We vonden geen betaling van dit e-mailadres met dit nummer, binnen de bedenktijd.';
    try {
      await email.send(
        question({
          to: office,
          topic: 'Een herroeping om na te kijken',
          name,
          email: sent.email,
          message: `Ontvangen op ${momentText(receivedAt.toISOString())}.\n\nAankoop: ${purchase}\n\n${found}\n\nTen laatste op ${dayText(lastRefundDay(receivedAt))} moet het geld terug zijn.`,
        }),
      );
    } catch (error) {
      await database.withdrawal.updateMany({ where: { id }, data: { reviewMailedAt: null } });
      throw error;
    }
  });
}
