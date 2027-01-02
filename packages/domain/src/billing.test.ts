import { expect, it } from 'vitest';
import {
  addMonths,
  canManageBilling,
  canPaymentBecome,
  decideChange,
  type Entitlements,
  giftPrice,
  isLive,
  nextAttempt,
  type Plan,
  type PlanCatalogue,
  readGiftCode,
  startOfMonth,
  unusedCredit,
  vatInside,
  writeGiftCode,
} from './billing.js';

const entitlements: Entitlements = {
  recipients: 1,
  imagesPerMessage: 1,
  messagesPerMonth: null,
  gazettesPerMonth: 1,
  publicationTypes: ['gazette'],
  printsPerMonth: 0,
};
const plan = (code: string, monthMinor: number): Plan => ({
  code,
  name: code,
  description: code,
  monthMinor,
  yearMinor: monthMinor * 10,
  giftable: true,
  entitlements,
});
const small = plan('small', 500);
const large = plan('large', 1_000);
const catalogue: PlanCatalogue = {
  currency: 'EUR',
  vat: { country: 'BE', rateBasisPoints: 2_100 },
  giftMonths: [3],
  giftValidMonths: 12,
  free: entitlements,
  plans: [small, large],
};

const day = (text: string) => new Date(`${text}T10:00:00Z`);
const half = new Date('2027-01-16T22:00:00Z');
const current = {
  status: 'active',
  planCode: 'small',
  billingInterval: 'month',
  currentPeriodStart: day('2027-01-01'),
  currentPeriodEnd: day('2027-02-01'),
  periodAmountMinor: 500,
  cancelAtPeriodEnd: false,
  providerCustomerId: 'customer' as string | null,
  nextPlanCode: null as string | null,
};
const decide = (change: Partial<typeof current> | null, target: Plan, interval = 'month') =>
  decideChange(
    catalogue,
    change && { ...current, ...change },
    { plan: target, interval: interval as 'month' | 'year' },
    half,
  );

it('starts, grows and shrinks a plan', () => {
  expect(decide(null, small)).toMatchObject({ kind: 'now', purpose: 'start', amountMinor: 500 });
  expect(decide({}, small)).toEqual({ kind: 'same' });
  expect(decide({ cancelAtPeriodEnd: true }, small)).toEqual({ kind: 'keep' });
  expect(decide({ nextPlanCode: 'large' }, small)).toEqual({ kind: 'keep' });
  expect(decide({}, large)).toEqual({
    kind: 'now',
    purpose: 'change',
    amountMinor: 750,
    creditMinor: 250,
  });
  expect(decide({}, small, 'year')).toMatchObject({ kind: 'now', amountMinor: 4_750 });
  const later = { kind: 'later', at: current.currentPeriodEnd };
  expect(decide({ planCode: 'large' }, small)).toEqual(later);
  expect(decide({ planCode: 'large' }, small, 'year')).toEqual(later);
  expect(decide({ billingInterval: 'year' }, small)).toEqual(later);
  // What is left is worth more than the larger plan, so nothing could be paid.
  expect(decide({ billingInterval: 'year', periodAmountMinor: 5_000 }, large)).toEqual(later);
});

it('treats presents and late payments with care', () => {
  const gift = { billingInterval: 'once', providerCustomerId: null };
  expect(decide(gift, small)).toMatchObject({ purpose: 'start', amountMinor: 500 });
  expect(decide(gift, large)).toMatchObject({ purpose: 'change', amountMinor: 750 });
  expect(decide({ ...gift, planCode: 'large' }, small)).toEqual({ kind: 'refused' });
  const late = { status: 'past_due', currentPeriodEnd: day('2027-01-10') };
  expect(decide(late, small)).toMatchObject({ purpose: 'renewal', amountMinor: 500 });
  expect(decide(late, large)).toMatchObject({ purpose: 'change', amountMinor: 1_000 });
  const over = { ...gift, currentPeriodEnd: day('2027-01-10') };
  expect(decide(over, small)).toMatchObject({ purpose: 'start' });
});

it('knows what is live', () => {
  const late = day('2027-02-02');
  expect(isLive(current, late)).toBe(true);
  expect(isLive({ ...current, cancelAtPeriodEnd: true }, late)).toBe(false);
  expect(isLive({ ...current, providerCustomerId: null }, late)).toBe(false);
  expect(isLive({ ...current, status: 'expired' }, half)).toBe(false);
});

it('counts months by the day on which it started', () => {
  expect(addMonths(day('2027-01-31'), 1)).toEqual(day('2027-02-28'));
  expect(addMonths(day('2027-02-28'), 1, 31)).toEqual(day('2027-03-31'));
  expect(addMonths(day('2027-11-30'), 3)).toEqual(day('2028-02-29'));
});

it('works with whole cents', () => {
  expect(unusedCredit(current, day('2026-12-01'))).toBe(500);
  expect(unusedCredit(current, day('2027-03-01'))).toBe(0);
  expect(unusedCredit({ ...current, periodAmountMinor: 333 }, half)).toBe(166);
  expect(vatInside(1_295, 2_100)).toBe(225);
  expect(giftPrice(small, 15)).toBe(6_500);
});

it('only lets a payment move forward', () => {
  expect(canPaymentBecome('pending', 'paid')).toBe(true);
  expect(canPaymentBecome('paid', 'paid')).toBe(false);
  expect(canPaymentBecome('paid', 'failed')).toBe(false);
  expect(canPaymentBecome('paid', 'refunded')).toBe(true);
  // The company can take a payment after it first said no.
  expect(canPaymentBecome('failed', 'paid')).toBe(true);
  expect(canPaymentBecome('refunded', 'paid')).toBe(false);
  expect(canPaymentBecome('authorized', 'authorized')).toBe(false);
});

it('tries again twice', () => {
  const since = day('2027-01-01');
  expect(nextAttempt(since, 1)).toEqual(day('2027-01-04'));
  expect(nextAttempt(since, 2)).toEqual(day('2027-01-08'));
  expect(nextAttempt(since, 3)).toBeNull();
});

it('starts a month at midnight in Belgium', () => {
  expect(startOfMonth(new Date('2027-01-31T23:30:00Z'))).toEqual(new Date('2027-01-31T23:00:00Z'));
  expect(startOfMonth(day('2027-07-15'))).toEqual(new Date('2027-06-30T22:00:00Z'));
});

it('writes codes that people can type over', () => {
  const code = writeGiftCode(Uint8Array.from([0, 68, 50, 20, 199, 66, 84, 182, 53, 207]));
  expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
  expect(readGiftCode(code.toLowerCase().replaceAll('-', ' '))).toBe(code);
  expect(readGiftCode('oil1-0000-0000-0000')).toBe('0111-0000-0000-0000');
  expect(readGiftCode('UUUU-0000-0000-0000')).toBeUndefined();
  expect(readGiftCode('0000')).toBeUndefined();
});

it('leaves the money to who manages the account', () => {
  expect(canManageBilling('owner') && canManageBilling('admin')).toBe(true);
  expect(canManageBilling('editor') || canManageBilling('member')).toBe(false);
});
