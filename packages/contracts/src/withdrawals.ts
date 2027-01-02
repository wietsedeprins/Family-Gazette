import { z } from 'zod';
import { paymentSchema } from './billing.js';
import { checkForm } from './forms.js';
import { emailSchema } from './identity.js';
import { page } from './tenancy.js';

/** What the law asks somebody to tell, and nothing more. A reason is never needed. */
export const withdrawalRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  /** Where the proof goes. */
  email: emailSchema,
  /** In their own words. With the number of the receipt we find it by ourselves. */
  purchase: z.string().trim().min(1).max(200),
});
export type WithdrawalRequest = z.infer<typeof withdrawalRequestSchema>;

export const withdrawalSchema = z.strictObject({
  receivedAt: z.iso.datetime(),
  purchase: z.string(),
  email: z.string(),
  /** Null when a person first has to look up which purchase it is. */
  refund: z
    .strictObject({
      amountMinor: z.number().int().min(0),
      currency: z.string().length(3),
      /** The last day on which the money is sent. */
      latestOn: z.iso.date(),
    })
    .nullable(),
});
export type Withdrawal = z.infer<typeof withdrawalSchema>;

/** Something that the person who asks has paid. */
export const purchaseSchema = paymentSchema
  .pick({
    id: true,
    purpose: true,
    planName: true,
    interval: true,
    months: true,
    amountMinor: true,
    currency: true,
  })
  .extend({
    receiptNumber: z.string(),
    /** For whom: the name of the family, or of who gets the present. */
    forName: z.string().nullable(),
    /** Days in Belgium. */
    paidOn: z.iso.date(),
    /** The last day to withdraw. Null for a renewal, which has no such days. */
    lastDay: z.iso.date().nullable(),
    canWithdraw: z.boolean(),
    withdrawnAt: z.iso.datetime().nullable(),
  });
export type Purchase = z.infer<typeof purchaseSchema>;
export const purchasePageSchema = page(purchaseSchema);
export type PurchasePage = z.infer<typeof purchasePageSchema>;

/** The words on the two buttons are in the law. Do not make them nicer. */
export const withdrawLabel = 'Hier de overeenkomst herroepen';
export const confirmWithdrawLabel = 'Herroeping bevestigen';

export const checkWithdrawalForm = (values: unknown) =>
  checkForm(withdrawalRequestSchema, values, {
    name: 'Vul je naam in, hoogstens 80 tekens.',
    purchase: 'Vul het nummer van je betaalbewijs in, of schrijf wat je kocht.',
  });

/** What the form says when the API refuses it. Another way to withdraw has to be in it. */
export const withdrawalProblems: Record<number, string> = {
  429: 'Dat waren veel herroepingen na elkaar. Wacht een uur, of schrijf ons via de contactpagina.',
};

const timeZone = 'Europe/Brussels';
const dayFormat = new Intl.DateTimeFormat('nl-BE', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone,
});
const timeFormat = new Intl.DateTimeFormat('nl-BE', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone,
});
/** '18 januari', for a day without a time. */
const shortDay = new Intl.DateTimeFormat('nl-BE', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const monthName = new Intl.DateTimeFormat('nl-BE', { month: 'long', timeZone: 'UTC' });
export const dayText = (day: string): string => shortDay.format(new Date(day));

/** '9 januari 2027 om 14.05 uur' */
export const momentText = (moment: string): string => {
  const date = new Date(moment);
  return `${dayFormat.format(date)} om ${timeFormat.format(date).replace(':', '.')} uur`;
};

/** Which day it is in Belgium. */
export const todayInBelgium = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);

const DAY_MS = 86_400_000;
const plus = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);

/** One leaf of the tear-off calendar. */
export interface CalendarLeaf {
  date: string;
  /** '9' */
  number: string;
  /** 'januari' */
  month: string;
  torn: boolean;
}
export function calendarLeaf(date: string, today = date): CalendarLeaf {
  const month = monthName.format(new Date(date));
  return { date, number: String(Number(date.slice(8))), month, torn: date < today };
}

/** The leaves from the day after the purchase up to the last one. */
export const calendarLeaves = (
  { paidOn, lastDay }: { paidOn: string; lastDay: string },
  today: string,
): CalendarLeaf[] => {
  const count = Math.round((Date.parse(lastDay) - Date.parse(paidOn)) / DAY_MS);
  return Array.from({ length: count }, (_, index) => calendarLeaf(plus(paidOn, index + 1), today));
};

/** 'nog 9 dagen', on the last day 'vandaag nog'. */
export function daysLeftText(lastDay: string, today: string): string {
  const days = Math.round((Date.parse(lastDay) - Date.parse(today)) / DAY_MS);
  if (days <= 0) return 'vandaag nog';
  return `nog ${days} ${days === 1 ? 'dag' : 'dagen'}`;
}

/** What a card says about the days of a purchase. */
export function describePurchase(purchase: Purchase, today: string): string {
  const { withdrawnAt, lastDay, canWithdraw } = purchase;
  if (withdrawnAt) return `Herroepen op ${momentText(withdrawnAt)}.`;
  if (!lastDay) return 'Een verlenging. De bedenktijd was bij de start.';
  if (!canWithdraw) return `De bedenktijd is voorbij sinds ${dayText(lastDay)}.`;
  const left = daysLeftText(lastDay, today);
  return left === 'vandaag nog'
    ? 'Vandaag is de laatste dag van je bedenktijd.'
    : `${left.charAt(0).toUpperCase()}${left.slice(1)} bedenktijd, tot en met ${dayText(lastDay)}.`;
}

/** What stays as it was, so that nobody is afraid to press the button. */
export const afterWithdrawal =
  'Jullie berichten en foto’s blijven staan. Zonder abonnement ga je verder met wat gratis is.';
