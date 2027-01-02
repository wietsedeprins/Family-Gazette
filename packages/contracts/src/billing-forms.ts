import {
  type ChoosePlanRequest,
  type CreateGift,
  createGiftRequestSchema,
  type EntitlementsView,
  type Gift,
  type PaymentView,
  type PlanQuote,
  type PlanView,
  type SubscriptionOverview,
} from './billing.js';
import { checkForm, type FormCheck } from './forms.js';

/** Dutch texts of the garden, where plans grow. For the website and the app. */
type Interval = ChoosePlanRequest['interval'];

/** '€ 12,95', with a space that never breaks. */
export const formatMoney = (minor: number, currency: string): string =>
  new Intl.NumberFormat('nl-BE', { style: 'currency', currency }).format(minor / 100);

const timeZone = 'Europe/Brussels';
const short = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'long', timeZone });
const long = new Intl.DateTimeFormat('nl-BE', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone,
});
/** With the year only when it is another one than now. */
export function billingDay(moment: string, now = new Date()): string {
  const day = new Date(moment);
  return (day.getFullYear() === now.getFullYear() ? short : long).format(day);
}
export const fullDay = (moment: string): string => long.format(new Date(moment));

const numbers = ['nul', 'één', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen'];
numbers.push('tien', 'elf', 'twaalf');
const inWords = (count: number) => numbers[count] ?? String(count);
const capitalise = (text: string) =>
  text.startsWith('éé') ? `Eé${text.slice(2)}` : text.charAt(0).toUpperCase() + text.slice(1);

/** 'zes maanden' */
export const monthsText = (months: number): string =>
  `${inWords(months)} ${months === 1 ? 'maand' : 'maanden'}`;

export const intervalTexts: Record<Interval, string> = { month: 'per maand', year: 'per jaar' };
export const priceOfPlan = (plan: PlanView, interval: Interval): number =>
  interval === 'year' ? plan.yearMinor : plan.monthMinor;

/** 'Per jaar, twee maanden gratis', as long as that is true for every plan. */
export function yearLabel(plans: readonly Pick<PlanView, 'monthMinor' | 'yearMinor'>[]): string {
  const free = plans.map(({ monthMinor, yearMinor }) => 12 - yearMinor / monthMinor);
  const [first = 0] = free;
  const same = Number.isInteger(first) && first > 0 && free.every((months) => months === first);
  return same ? `Per jaar, ${monthsText(first)} gratis` : 'Per jaar';
}

/** What is in a plan, from what the API really allows. */
export function planPerks(plan: EntitlementsView): string[] {
  const { recipients, gazettesPerMonth, printsPerMonth, messagesPerMonth } = plan;
  return [
    `Voor ${inWords(recipients)} ${recipients === 1 ? 'lezer' : 'lezers'}`,
    gazettesPerMonth === 1
      ? 'Elke maand een krant'
      : `${capitalise(inWords(gazettesPerMonth))} kranten per maand voor elke lezer`,
    printsPerMonth === 0
      ? 'Lezen op een scherm'
      : `${capitalise(inWords(printsPerMonth))} ${printsPerMonth === 1 ? 'gedrukt exemplaar' : 'gedrukte exemplaren'} per maand`,
    ...(plan.publicationTypes.includes('yearbook') ? ['Jaarboek inbegrepen'] : []),
    `${capitalise(inWords(plan.imagesPerMessage))} foto’s per bericht`,
    messagesPerMonth === null
      ? 'Zoveel berichten als je wil'
      : `${messagesPerMonth} berichten per maand`,
  ];
}

/** How much of the plan is used. Without what has no limit. */
export function planUsage({
  entitlements,
  usage,
}: Pick<SubscriptionOverview, 'entitlements' | 'usage'>): { label: string; text: string }[] {
  const of = (used: number, limit: number) => `${used} van ${limit}`;
  const { messagesPerMonth, printsPerMonth, recipients } = entitlements;
  return [
    { label: 'Lezers', text: of(usage.recipients, recipients) },
    ...(messagesPerMonth === null
      ? []
      : [{ label: 'Berichten deze maand', text: of(usage.messages, messagesPerMonth) }]),
    ...(printsPerMonth === 0
      ? []
      : [{ label: 'Exemplaren deze maand', text: of(usage.prints, printsPerMonth) }]),
  ];
}

/** How many copies the family can still order this month. */
export const printsLeft = ({
  entitlements,
  usage,
}: Pick<SubscriptionOverview, 'entitlements' | 'usage'>): number =>
  Math.max(0, entitlements.printsPerMonth - usage.prints);
export const noPrintsLeft = ({ entitlements }: Pick<SubscriptionOverview, 'entitlements'>) =>
  entitlements.printsPerMonth === 0
    ? 'In jullie abonnement zit geen krant op papier.'
    : 'Alle exemplaren van deze maand zijn besteld. Volgende maand komen er nieuwe bij.';

export const subscriptionTitle = ({ subscription }: Pick<SubscriptionOverview, 'subscription'>) =>
  subscription?.planName ?? 'Een klein begin';

/** 'Bloeit tot 2 februari, daarna € 12,95 per maand.' */
export function describeSubscription(
  { subscription }: Pick<SubscriptionOverview, 'subscription'>,
  now = new Date(),
): string {
  if (!subscription) return 'Jullie krant groeit zonder abonnement. Groter planten kan altijd.';
  const { interval, status, renewal, planCode, currency, graceEndsAt } = subscription;
  if (status === 'past_due' && graceEndsAt) {
    return `De laatste betaling lukte niet. Alles blijft groeien tot ${billingDay(graceEndsAt, now)}.`;
  }
  const end = billingDay(subscription.currentPeriodEnd, now);
  if (interval === 'once') return `Een cadeau dat bloeit tot ${end}. Daarna stopt het vanzelf.`;
  if (!renewal) return `Bloeit nog tot ${end}, en stopt dan.`;
  const price = `${formatMoney(renewal.amountMinor, currency)} ${intervalTexts[renewal.interval]}`;
  return renewal.planCode === planCode && renewal.interval === interval
    ? `Bloeit tot ${end}, daarna ${price}.`
    : `Bloeit tot ${end}. Daarna wordt het ${renewal.planName}, voor ${price}.`;
}

/** What choosing a plan does, before anybody presses the button. */
export function describeQuote(quote: PlanQuote, now = new Date()): string {
  const { effect, amountMinor, creditMinor, currency, startsAt } = quote;
  if (effect === 'none') return 'Dit groeit nu bij jullie.';
  if (effect === 'keep') return 'Dan loopt jullie abonnement gewoon door. Je betaalt nu niets.';
  if (effect === 'refused') return 'Dit kan pas als het cadeau uitgebloeid is.';
  if (effect === 'later') {
    const day = startsAt ? ` op ${billingDay(startsAt, now)}` : ' later';
    return `Dit begint${day}. Vandaag betaal je niets.`;
  }
  const price = formatMoney(amountMinor, currency);
  return creditMinor > 0
    ? `Je betaalt nu ${price}. Wat jullie al betaalden, is eraf.`
    : `Je betaalt nu ${price}.`;
}

export const paymentStatusTexts: Record<PaymentView['status'], string> = {
  pending: 'Nog te betalen',
  authorized: 'In behandeling',
  paid: 'Betaald',
  failed: 'Mislukt',
  refunded: 'Terugbetaald',
  cancelled: 'Geannuleerd',
};
/** 'Op papier, per maand' or 'Op papier, zes maanden cadeau' */
export const paymentName = ({
  planName,
  interval,
  months,
}: Pick<PaymentView, 'planName' | 'interval' | 'months'>): string =>
  `${planName}, ${interval === 'once' ? `${monthsText(months)} cadeau` : intervalTexts[interval]}`;
/** Whether the payment company still has to say how it ends. */
export const isPaying = ({ status }: Pick<PaymentView, 'status'>): boolean =>
  status === 'pending' || status === 'authorized';

const unreachable =
  'De betaalpartner antwoordt even niet. Er is niets betaald. Probeer het straks.';
export const planProblems: Record<number, string> = {
  400: 'Dit abonnement is er niet meer. Kijk nog eens naar het aanbod.',
  403: 'Alleen wie het account van de familie beheert, kan dit.',
  404: 'Alleen wie het account van de familie beheert, kan dit.',
  409: 'Hier is intussen iets veranderd. Kijk na of het nog klopt, en druk dan nog eens.',
  429: 'Dat waren veel betalingen na elkaar. Probeer het over een uur opnieuw.',
  502: unreachable,
  503: unreachable,
};

export const giftProblems: Record<number, string> = {
  ...planProblems,
  400: 'Dit cadeau is er niet meer. Kijk nog eens naar het aanbod.',
  409: 'Die betaling is al afgerond. Druk nog eens om een nieuw zakje te geven.',
};
/** A form has one text per field. An address only counts when we mail the packet. */
export function checkGiftForm(values: Record<string, string>): FormCheck<CreateGift> {
  const { months, recipientEmail, delivery } = values;
  const check = checkForm(
    createGiftRequestSchema,
    {
      ...values,
      months: Number(months),
      recipientEmail: delivery === 'email' ? (recipientEmail ?? '') : null,
    },
    {
      planCode: 'Kies wat je geeft.',
      months: 'Kies hoelang je geeft.',
      senderName: 'Vul je naam in, hoogstens 80 tekens.',
      recipientName: 'Vul in voor wie het is, hoogstens 80 tekens.',
      message: 'Gebruik hoogstens 400 tekens.',
      delivery: 'Kies hoe je het geeft.',
      recipientEmail: 'Vul een geldig e-mailadres in, zoals oma@voorbeeld.be.',
    },
  );
  return check.ok ? { ok: true, data: createGiftRequestSchema.parse(check.data) } : check;
}

export function describeGift(
  gift: Pick<Gift, 'status' | 'expiresAt' | 'redeemedAt' | 'delivery' | 'recipientEmail'>,
): string {
  const { status, expiresAt, redeemedAt, delivery, recipientEmail } = gift;
  if (status === 'pending') return 'Dit zakje is nog niet betaald.';
  if (status === 'void') return 'Je kreeg je geld terug. De code werkt niet meer.';
  if (status === 'redeemed') return `Uitgepakt op ${redeemedAt ? fullDay(redeemedAt) : 'een dag'}.`;
  if (status === 'expired') return 'De code is verlopen. Niemand pakte het zakje uit.';
  const until = expiresAt ? ` Dat kan tot ${fullDay(expiresAt)}.` : '';
  return delivery === 'email' && recipientEmail
    ? `We mailden het naar ${recipientEmail}. Het is nog niet uitgepakt.${until}`
    : `Het is nog niet uitgepakt.${until}`;
}

export const giftCodeProblems: Record<number, string> = {
  400: 'Een code heeft 16 tekens, zoals 7KQ4-M2XP-R9DT-H3WC.',
  404: 'Deze code kennen we niet. Kijk ze nog eens na.',
  409: 'Dit zakje is al uitgepakt.',
  410: 'Dit zakje is over datum. De code werkt niet meer.',
  429: 'Dat waren veel codes na elkaar. Wacht een kwartier en probeer opnieuw.',
};
export const redeemProblems: Record<number, string> = {
  ...giftCodeProblems,
  403: 'Alleen een beheerder van de familie kan het zakje uitpakken.',
  409: 'Jullie hebben al een ander abonnement. Bewaar het zakje en pak het uit als dat stopt.',
};
