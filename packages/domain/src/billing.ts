import type { PublicationType } from './publication.js';
import type { TenantRole } from './tenancy.js';

/** What a family can do. `null` means without a limit. */
export interface Entitlements {
  /** People who get a gazette. Residents that a care organization shares do not count. */
  recipients: number;
  imagesPerMessage: number;
  messagesPerMonth: number | null;
  /** Gazettes for one recipient in a calendar month. */
  gazettesPerMonth: number;
  publicationTypes: readonly PublicationType[];
  /** Copies on paper in a calendar month, for the whole family. */
  printsPerMonth: number;
}

export interface Plan {
  /** Stored with subscriptions and payments, so it never changes. */
  code: string;
  name: string;
  description: string;
  /** In the smallest unit of the currency, VAT included. */
  monthMinor: number;
  yearMinor: number;
  /** Whether it can be given as a present. */
  giftable: boolean;
  entitlements: Entitlements;
}

export interface PlanCatalogue {
  currency: string;
  vat: { country: string; rateBasisPoints: number };
  giftMonths: readonly number[];
  giftValidMonths: number;
  /** For a family without a subscription. */
  free: Entitlements;
  /** From small to large: a later plan is an upgrade. */
  plans: readonly Plan[];
}

export const findPlan = (catalogue: PlanCatalogue, code: string): Plan | undefined =>
  catalogue.plans.find((plan) => plan.code === code);

export const billingIntervals = ['month', 'year'] as const;
export type BillingInterval = (typeof billingIntervals)[number];
/** `once` is a present: it ends by itself. */
export type SubscriptionInterval = BillingInterval | 'once';
export const monthsIn = (interval: BillingInterval): number => (interval === 'year' ? 12 : 1);

export const priceOf = (plan: Plan, interval: BillingInterval): number =>
  interval === 'year' ? plan.yearMinor : plan.monthMinor;

/** Whole years at the price of a year, the rest per month. */
export const giftPrice = (plan: Plan, months: number): number =>
  Math.floor(months / 12) * plan.yearMinor + (months % 12) * plan.monthMinor;

export const subscriptionStatuses = [
  'trialing',
  'active',
  'past_due',
  'paused',
  'cancelled',
  'expired',
] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];
/** An index allows one of these for each family. */
export const liveSubscriptionStatuses = [
  'trialing',
  'active',
  'past_due',
] as const satisfies readonly SubscriptionStatus[];

export interface SubscriptionFacts {
  status: string;
  planCode: string;
  billingInterval: string;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  /** What the current period is worth: what was paid for it and what was brought along. */
  periodAmountMinor: number;
  cancelAtPeriodEnd: boolean;
  /** Who the payment company charges. Null when nobody agreed to be charged again. */
  providerCustomerId: string | null;
}

export const renews = (
  subscription: Pick<SubscriptionFacts, 'cancelAtPeriodEnd' | 'providerCustomerId'>,
): boolean => !subscription.cancelAtPeriodEnd && subscription.providerCustomerId !== null;

/** What ends by itself stops on time, also when the worker is late. */
export function isLive(subscription: SubscriptionFacts, now: Date): boolean {
  return (
    (liveSubscriptionStatuses as readonly string[]).includes(subscription.status) &&
    (renews(subscription) || subscription.currentPeriodEnd > now)
  );
}

/** The same day of a later month, or its last day. The anchor keeps the 31st after a February. */
export function addMonths(date: Date, months: number, anchorDay = date.getUTCDate()): Date {
  const result = new Date(date);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(anchorDay, lastDay));
  return result;
}

/** The part of the current period that is still to come, rounded down to a cent. */
export function unusedCredit(
  subscription: Pick<
    SubscriptionFacts,
    'currentPeriodStart' | 'currentPeriodEnd' | 'periodAmountMinor'
  >,
  now: Date,
): number {
  const start = subscription.currentPeriodStart.getTime();
  const end = subscription.currentPeriodEnd.getTime();
  const left = Math.min(Math.max(end - now.getTime(), 0), end - start);
  return end > start ? Math.floor((subscription.periodAmountMinor * left) / (end - start)) : 0;
}

export type PlanChange =
  /** Nothing to do. */
  | { kind: 'same' }
  /** Takes back a cancellation or a change that was planned. */
  | { kind: 'keep' }
  /** A new period starts as soon as this is paid. */
  | { kind: 'now'; purpose: PaymentPurpose; amountMinor: number; creditMinor: number }
  /** The next period has the other plan. Nothing is paid now. */
  | { kind: 'later'; at: Date }
  /** A present cannot become something smaller before it ends. */
  | { kind: 'refused' };

export const paymentPurposes = ['start', 'renewal', 'change', 'gift'] as const;
export type PaymentPurpose = (typeof paymentPurposes)[number];

/**
 * More is for now and less is for later. Who takes a larger plan, or goes from months to years,
 * starts a new period and pays its price without the unused part of the old one. Everything else
 * waits for the end of the period, so nobody has to get money back.
 */
export function decideChange(
  catalogue: PlanCatalogue,
  current: (SubscriptionFacts & { nextPlanCode: string | null }) | null,
  target: { plan: Plan; interval: BillingInterval },
  now: Date,
): PlanChange {
  const price = priceOf(target.plan, target.interval);
  const full = { kind: 'now', amountMinor: price, creditMinor: 0 } as const;
  if (!current || !isLive(current, now)) return { ...full, purpose: 'start' };

  const samePlan = current.planCode === target.plan.code;
  const gift = current.billingInterval === 'once';
  if (samePlan && (gift || current.billingInterval === target.interval)) {
    if (current.status === 'past_due') return { ...full, purpose: 'renewal' };
    // Continues after what is left.
    if (current.providerCustomerId === null) return { ...full, purpose: 'start' };
    return { kind: current.cancelAtPeriodEnd || current.nextPlanCode ? 'keep' : 'same' };
  }

  const rank = (code: string) => catalogue.plans.findIndex((plan) => plan.code === code);
  const larger = rank(target.plan.code) > rank(current.planCode);
  const longer = samePlan && current.billingInterval === 'month' && target.interval === 'year';
  if (current.status === 'past_due') return { ...full, purpose: 'change' };
  const creditMinor = unusedCredit(current, now);
  if ((larger || longer) && creditMinor < price) {
    return { kind: 'now', purpose: 'change', amountMinor: price - creditMinor, creditMinor };
  }
  return current.providerCustomerId === null
    ? { kind: 'refused' }
    : { kind: 'later', at: current.currentPeriodEnd };
}

export const paymentStatuses = [
  'pending',
  'authorized',
  'paid',
  'failed',
  'refunded',
  'cancelled',
] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

/** News can come twice, late or out of order. What was paid can only be paid back. */
export function canPaymentBecome(from: PaymentStatus, to: PaymentStatus): boolean {
  if (from === to || to === 'pending') return false;
  if (from === 'paid') return to === 'refunded';
  if (from === 'refunded') return false;
  if (from === 'failed' || from === 'cancelled') return to === 'paid';
  return to !== 'authorized' || from === 'pending';
}

const DAY = 24 * 60 * 60 * 1_000;
/** Days after the first failure on which we try again. */
const retryDays = [3, 7];
/** As long as this, nothing changes for the family. */
export const graceDays = 14;

/** When to charge again after this many failures. Null when only the family can pay. */
export function nextAttempt(pastDueSince: Date, failures: number): Date | null {
  const days = retryDays[failures - 1];
  return days === undefined ? null : new Date(pastDueSince.getTime() + days * DAY);
}
export const graceEnd = (pastDueSince: Date): Date =>
  new Date(pastDueSince.getTime() + graceDays * DAY);

/** The VAT inside a price that includes it. */
export const vatInside = (amountMinor: number, rateBasisPoints: number): number =>
  Math.round((amountMinor * rateBasisPoints) / (10_000 + rateBasisPoints));

/** Paying is for who manages the account. Being in the family is not enough, and not needed. */
export const canManageBilling = (role: TenantRole): boolean => role === 'owner' || role === 'admin';

/** Limits count per calendar month in Belgium, where the families are. */
export function startOfMonth(now: Date, timeZone = 'Europe/Brussels'): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).format(now);
  const utc = new Date(`${parts.slice(0, 7)}-01T00:00:00Z`);
  const hours = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(utc),
  );
  return new Date(utc.getTime() - hours * 60 * 60 * 1_000);
}

/** No letters that look like a number, and no U. */
const codeSigns = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 16;

/** 80 bits as four groups that someone can type over from paper. */
export function writeGiftCode(bytes: Uint8Array): string {
  const bits = [...bytes.subarray(0, 10)].map((b) => b.toString(2).padStart(8, '0')).join('');
  const signs = bits.match(/.{5}/g)?.map((five) => codeSigns[parseInt(five, 2)]) ?? [];
  return (signs.join('').match(/.{4}/g) ?? []).join('-');
}

/** Forgives spaces, small letters, and an O for a 0. Undefined when it can never be a code. */
export function readGiftCode(text: string): string | undefined {
  const signs = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (signs.length !== CODE_LENGTH || [...signs].some((s) => !codeSigns.includes(s))) {
    return undefined;
  }
  return signs.match(/.{4}/g)?.join('-');
}

export const giftStatuses = ['pending', 'active', 'redeemed', 'void'] as const;
export type GiftStatus = (typeof giftStatuses)[number];
export const giftDeliveries = ['print', 'email'] as const;
export type GiftDelivery = (typeof giftDeliveries)[number];

export const paymentProviders = ['mock', 'mollie'] as const;
export type PaymentProviderCode = (typeof paymentProviders)[number];

export const BILLING_QUEUE = 'billing';
