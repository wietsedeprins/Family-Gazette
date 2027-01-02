/** Days are texts such as '2027-01-31', so no time zone can shift them. */
const DAY_MS = 86_400_000;
const pad = (value: number, length = 2) => String(value).padStart(length, '0');
const toDay = (year: number, month: number, day: number) =>
  `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
const yearOf = (day: string) => Number(day.slice(0, 4));

/** Which day it is now where the family lives. */
export function todayIn(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return toDay(part('year'), part('month'), part('day'));
}

export const addDays = (day: string, count: number): string =>
  new Date(new Date(day).getTime() + count * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string): number =>
  Math.round((new Date(to).getTime() - new Date(from).getTime()) / DAY_MS);

/** The month is 1 to 12. */
export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The day of a month, or its last day when the month is shorter. */
const dayIn = (year: number, month: number, day: number) =>
  toDay(year, month, Math.min(day, daysInMonth(year, month)));

export interface BirthDate {
  day: number;
  month: number;
  /** Null when the family does not tell it. */
  year: number | null;
}

/** Without a year, 29 February is a day that exists. */
export const isBirthDate = ({ day, month, year }: BirthDate): boolean =>
  day >= 1 && month >= 1 && month <= 12 && day <= daysInMonth(year ?? 2000, month);

export interface Celebration {
  date: string;
  /** How old somebody gets, or null when we do not know the year. */
  age: number | null;
}

/** Every birthday from the first day up to and including the last. 29 February becomes the 28th. */
export function celebrationsBetween(born: BirthDate, first: string, last: string): Celebration[] {
  const found: Celebration[] = [];
  for (let year = yearOf(first); year <= yearOf(last); year++) {
    const date = dayIn(year, born.month, born.day);
    const age = born.year === null ? null : year - born.year;
    // The day of the birth itself is news, and not a birthday.
    if (date >= first && date <= last && (age === null || age > 0)) found.push({ date, age });
  }
  return found;
}

/** The first birthday from today on, and today counts. */
export function nextCelebration(born: BirthDate, today: string): Celebration {
  const year = Math.max(yearOf(today), (born.year ?? 0) + 1);
  const date = dayIn(year, born.month, born.day);
  const next = date >= today ? year : year + 1;
  return {
    date: dayIn(next, born.month, born.day),
    age: born.year === null ? null : next - born.year,
  };
}

/** Whose days and weeks the statistics follow. */
export const statisticsTimeZone = 'Europe/Brussels';

/** How many days before it closes a family hears about it. */
export const closingNoticeDays = 3;

export interface Closing {
  /** The first day of which the messages are for this gazette. */
  opensOn: string;
  closesOn: string;
  daysLeft: number;
}

/** When the gazette of now closes. On the day itself it is still open. */
export function closingOf(closingDay: number, today: string): Closing {
  const inMonth = (offset: number) => {
    const first = new Date(Date.UTC(yearOf(today), Number(today.slice(5, 7)) - 1 + offset, 1));
    return dayIn(first.getUTCFullYear(), first.getUTCMonth() + 1, closingDay);
  };
  const at = inMonth(0) >= today ? 0 : 1;
  const closesOn = inMonth(at);
  return {
    opensOn: addDays(inMonth(at - 1), 1),
    closesOn,
    daysLeft: daysBetween(today, closesOn),
  };
}
