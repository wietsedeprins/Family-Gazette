import { expect, it } from 'vitest';
import type { EntitlementsView, PlanQuote, SubscriptionOverview } from './billing.js';
import {
  checkGiftForm,
  describeGift,
  describeQuote,
  describeSubscription,
  formatMoney,
  paymentName,
  planPerks,
  planUsage,
  printsLeft,
  yearLabel,
} from './billing-forms.js';
import { describeProblem } from './forms.js';

/** The space after the sign is one that does not break. */
const plain = (text: string) => text.replaceAll('\u00a0', ' ');
const now = new Date('2027-01-02T10:00:00.000Z');

const entitlements: EntitlementsView = {
  recipients: 4,
  imagesPerMessage: 10,
  messagesPerMonth: null,
  gazettesPerMonth: 1,
  publicationTypes: ['gazette'],
  printsPerMonth: 1,
};
type Subscription = NonNullable<SubscriptionOverview['subscription']>;
const subscription: Subscription = {
  planCode: 'op-papier',
  planName: 'Op papier',
  interval: 'month',
  status: 'active',
  currentPeriodStart: '2027-01-02T09:00:00.000Z',
  currentPeriodEnd: '2027-02-02T09:00:00.000Z',
  renewal: { planCode: 'op-papier', planName: 'Op papier', interval: 'month', amountMinor: 1_295 },
  currency: 'EUR',
  graceEndsAt: null,
};
const quote: PlanQuote = {
  effect: 'pay_now',
  amountMinor: 1_848,
  creditMinor: 647,
  currency: 'EUR',
  startsAt: null,
};

it('writes money as people in Belgium do', () => {
  expect(plain(formatMoney(1_295, 'EUR'))).toBe('€ 12,95');
});

it('says what is in a plan', () => {
  expect(planPerks(entitlements)).toEqual([
    'Voor vier lezers',
    'Elke maand een krant',
    'Eén gedrukt exemplaar per maand',
    'Tien foto’s per bericht',
    'Zoveel berichten als je wil',
  ]);
  const large = planPerks({
    ...entitlements,
    gazettesPerMonth: 2,
    printsPerMonth: 0,
    messagesPerMonth: 20,
    publicationTypes: ['gazette', 'yearbook'],
  });
  expect(large).toContain('Twee kranten per maand voor elke lezer');
  expect(large).toContain('Lezen op een scherm');
  expect(large).toContain('Jaarboek inbegrepen');
  expect(large).toContain('20 berichten per maand');
});

it('only promises free months when every plan has them', () => {
  const two = { monthMinor: 495, yearMinor: 4_950 };
  expect(yearLabel([two])).toBe('Per jaar, twee maanden gratis');
  expect(yearLabel([two, { monthMinor: 1_000, yearMinor: 11_000 }])).toBe('Per jaar');
  expect(yearLabel([{ monthMinor: 1_000, yearMinor: 9_999 }])).toBe('Per jaar');
});

it('counts what is used, and never below zero', () => {
  const overview = { entitlements, usage: { recipients: 2, messages: 7, prints: 3 } };
  expect(planUsage(overview)).toEqual([
    { label: 'Lezers', text: '2 van 4' },
    { label: 'Exemplaren deze maand', text: '3 van 1' },
  ]);
  expect(printsLeft(overview)).toBe(0);
});

it.each<[Partial<Subscription> | null, string]>([
  [null, 'Jullie krant groeit zonder abonnement. Groter planten kan altijd.'],
  [{}, 'Bloeit tot 2 februari, daarna € 12,95 per maand.'],
  [{ renewal: null }, 'Bloeit nog tot 2 februari, en stopt dan.'],
  [
    { interval: 'once', renewal: null, currentPeriodEnd: '2028-01-02T09:00:00.000Z' },
    'Een cadeau dat bloeit tot 2 januari 2028. Daarna stopt het vanzelf.',
  ],
  [
    { status: 'past_due', graceEndsAt: '2027-01-16T09:00:00.000Z' },
    'De laatste betaling lukte niet. Alles blijft groeien tot 16 januari.',
  ],
  [
    {
      renewal: { planCode: 'digitaal', planName: 'Digitaal', interval: 'year', amountMinor: 4_950 },
    },
    'Bloeit tot 2 februari. Daarna wordt het Digitaal, voor € 49,50 per jaar.',
  ],
])('says how long it goes on', (change, text) =>
  expect(
    plain(describeSubscription({ subscription: change && { ...subscription, ...change } }, now)),
  ).toBe(text),
);

it.each<[Partial<PlanQuote>, string]>([
  [{}, 'Je betaalt nu € 18,48. Wat jullie al betaalden, is eraf.'],
  [{ creditMinor: 0, amountMinor: 2_495 }, 'Je betaalt nu € 24,95.'],
  [
    { effect: 'later', startsAt: '2027-02-02T09:00:00.000Z' },
    'Dit begint op 2 februari. Vandaag betaal je niets.',
  ],
  [{ effect: 'refused' }, 'Dit kan pas als het cadeau uitgebloeid is.'],
])('says what a choice costs before it is made', (change, text) =>
  expect(plain(describeQuote({ ...quote, ...change }, now))).toBe(text),
);

it('names a payment', () => {
  expect(paymentName({ planName: 'Op papier', interval: 'month', months: 1 })).toBe(
    'Op papier, per maand',
  );
  expect(paymentName({ planName: 'Op papier', interval: 'once', months: 6 })).toBe(
    'Op papier, zes maanden cadeau',
  );
});

it('asks for an address only when the packet is mailed', () => {
  const values = {
    planCode: 'op-papier',
    months: '6',
    senderName: 'Lotte',
    recipientName: 'Oma Jeanne',
    message: '',
    recipientEmail: 'half',
  };
  expect(checkGiftForm({ ...values, delivery: 'print' })).toMatchObject({
    ok: true,
    data: { months: 6, recipientEmail: null },
  });
  expect(checkGiftForm({ ...values, delivery: 'email' })).toEqual({
    ok: false,
    errors: { recipientEmail: 'Vul een geldig e-mailadres in, zoals oma@voorbeeld.be.' },
  });
  expect(checkGiftForm({ delivery: 'print' })).toMatchObject({
    ok: false,
    errors: { months: 'Kies hoelang je geeft.', recipientName: expect.any(String) },
  });
});

it('tells the giver how the present is doing', () => {
  const gift = {
    status: 'active',
    delivery: 'email',
    recipientEmail: 'oma@voorbeeld.be',
    expiresAt: '2028-01-02T09:00:00.000Z',
    redeemedAt: null,
  } as const;
  expect(describeGift(gift)).toBe(
    'We mailden het naar oma@voorbeeld.be. Het is nog niet uitgepakt. Dat kan tot 2 januari 2028.',
  );
  expect(describeGift({ ...gift, status: 'redeemed', redeemedAt: gift.expiresAt })).toBe(
    'Uitgepakt op 2 januari 2028.',
  );
});

it('says that a plan is too small, and what helps', () => {
  expect(describeProblem(402)).toMatch(/abonnement/);
});
