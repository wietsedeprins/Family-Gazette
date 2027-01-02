import type { PaymentPurpose } from './billing.js';
import { addDays, daysBetween, todayIn } from './calendar.js';

/** How long a consumer can think it over, and how long we have to give the money back. */
export const withdrawalDays = 14;
export const refundDays = 14;
/** The days of the law are days in Belgium. */
const timeZone = 'Europe/Brussels';

/** A renewal goes on with an agreement that was there already, so it starts no new days. */
const withNewDays: readonly PaymentPurpose[] = ['start', 'change', 'gift'];
export const startsWithdrawal = (purpose: PaymentPurpose): boolean => withNewDays.includes(purpose);

/** The day itself does not count, and the last one does until midnight. */
export const lastWithdrawalDay = (paidAt: Date): string =>
  addDays(todayIn(timeZone, paidAt), withdrawalDays);

export const canWithdraw = (
  { purpose, paidAt }: { purpose: PaymentPurpose; paidAt: Date },
  now: Date,
): boolean => startsWithdrawal(purpose) && todayIn(timeZone, now) <= lastWithdrawalDay(paidAt);

/** How many days are left after today. Below zero it is over. */
export const withdrawalDaysLeft = (paidAt: Date, now: Date): number =>
  daysBetween(todayIn(timeZone, now), lastWithdrawalDay(paidAt));

export const lastRefundDay = (receivedAt: Date): string =>
  addDays(todayIn(timeZone, receivedAt), refundDays);

/** The number of a receipt, wherever somebody wrote it in a sentence. */
export const findReceiptNumber = (text: string): string | undefined =>
  /(?<!\d)\d{4}-\d{6}(?!\d)/.exec(text)?.[0];
