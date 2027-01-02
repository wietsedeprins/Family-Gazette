import { z } from 'zod';

/**
 * What kind of page somebody looked at. Whatever is not in this list is `other`, so the address with
 * the id of a family or a message never leaves the browser.
 */
export const statisticPageSchema = z.enum([
  'start',
  'sign-up',
  'sign-in',
  'password',
  'invitation',
  'present',
  'plans',
  'families',
  'family',
  'messages',
  'birthdays',
  'chat',
  'translations',
  'kiosk',
  'gazette',
  'organization',
  'own-data',
  'other',
]);
export type StatisticPage = z.infer<typeof statisticPageSchema>;

/** How somebody found us. The address of the page they came from is not sent. */
export const visitSourceSchema = z.enum(['invitation', 'search', 'social', 'other', 'direct']);
export type VisitSource = z.infer<typeof visitSourceSchema>;

/** A random number in a cookie that somebody said yes to. */
const visitorIdSchema = z.uuidv4();

const visitEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('page'),
    page: statisticPageSchema,
    /** Only with the first page of a visit. */
    source: visitSourceSchema.optional(),
    /** Until the largest part of the page could be seen. */
    loadMs: z.number().int().min(0).max(60_000).optional(),
  }),
  /** Somebody made an account. */
  z.strictObject({ kind: z.literal('account'), page: statisticPageSchema }),
  /** Something broke on the page. What it said is not sent, because it can hold words of a family. */
  z.strictObject({ kind: z.literal('error'), page: statisticPageSchema }),
]);
export type VisitEvent = z.infer<typeof visitEventSchema>;

export const visitEventsRequestSchema = z.strictObject({
  visitorId: visitorIdSchema,
  events: z.array(visitEventSchema).min(1).max(20),
});
export type VisitEventsRequest = z.infer<typeof visitEventsRequestSchema>;

/** Only counted, so without who it was. */
export const consentAnswerRequestSchema = z.strictObject({ answer: z.enum(['yes', 'no']) });
export type ConsentAnswerRequest = z.infer<typeof consentAnswerRequestSchema>;

export const forgetVisitorRequestSchema = z.strictObject({ visitorId: visitorIdSchema });
export type ForgetVisitorRequest = z.infer<typeof forgetVisitorRequestSchema>;

/** The last weeks up to today, or one month for the report. */
export const statisticsQuerySchema = z
  .object({
    weeks: z.coerce.number().pipe(z.literal([4, 12, 52])),
    month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),
  })
  .partial()
  .refine(({ weeks, month }) => !(weeks && month), { path: ['month'], message: 'or weeks' });
export type StatisticsQuery = z.infer<typeof statisticsQuerySchema>;

const count = z.number().int().min(0);

const totalsSchema = z.strictObject({
  /** Only people who said yes to the cookie, so the real number is higher. */
  visitors: count,
  newAccounts: count,
  /** Somebody wrote, chatted or finished a gazette. */
  activeFamilies: count,
  messages: count,
  photos: count,
  gazettes: count,
  newSubscriptions: count,
  cancellations: count,
  gifts: count,
  failedPayments: count,
  /** What was paid, less what was paid back, in cents. */
  receivedMinor: z.number().int(),
});
export type StatisticsTotals = z.infer<typeof totalsSchema>;

export const statisticsSchema = z.strictObject({
  from: z.iso.date(),
  /** The last day that counts. */
  to: z.iso.date(),
  currency: z.string(),
  totals: totalsSchema,
  /** The same over as many days just before. */
  previous: totalsSchema,
  /** Seven days each, counted back from the last day. The first one can be shorter. */
  weeks: z.array(z.strictObject({ from: z.iso.date(), visitors: count })),
  /** People who said yes or no to the cookie. */
  consent: z.strictObject({ yes: count, no: count }),
  /** Visitors by how they came in first. */
  sources: z.record(visitSourceSchema, count),
  /** Visitors with the cookie: how many of them made an account. */
  visits: z.strictObject({ visitors: count, sawSignUp: count, madeAccount: count }),
  /** Every account that was made in this time, also without the cookie, and how far it came. */
  accounts: z.strictObject({
    made: count,
    inFamily: count,
    wroteMessage: count,
    gotGazette: count,
  }),
  pages: z.array(
    z.strictObject({
      page: statisticPageSchema,
      views: count,
      /** Three out of four times it was at least this fast. Null without a measurement. */
      loadMs: count.nullable(),
      errors: count,
    }),
  ),
  /** Requests that our own server could not answer. */
  serverErrors: count,
});
export type Statistics = z.infer<typeof statisticsSchema>;
