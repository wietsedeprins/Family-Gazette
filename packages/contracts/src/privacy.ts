import { z } from 'zod';
import { page } from './tenancy.js';

/** What somebody can ask about their own data. */
export const createDataRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('export') }),
  // The end of an account asks for the password once more, because a phone can lie open on a table.
  z.object({ kind: z.literal('deletion'), password: z.string().min(1).max(128) }),
]);
export type CreateDataRequest = z.infer<typeof createDataRequestSchema>;

export const dataRequestSchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum(['export', 'deletion']),
  /** An export goes from `queued` to `ready` and `expired`, or `failed`. A deletion is `scheduled`
   * until it is `cancelled`. */
  status: z.enum(['queued', 'ready', 'expired', 'failed', 'scheduled', 'cancelled', 'done']),
  createdAt: z.iso.datetime(),
  /** When the account goes. */
  scheduledFor: z.iso.datetime().nullable(),
  /** Until when the file can be fetched. */
  expiresAt: z.iso.datetime().nullable(),
  sizeBytes: z.number().int().nullable(),
});
export type DataRequest = z.infer<typeof dataRequestSchema>;

export const dataOverviewSchema = z.strictObject({
  /** The newest of each kind, or null. */
  export: dataRequestSchema.nullable(),
  deletion: dataRequestSchema.nullable(),
  /** Others who would be left without anybody in charge. Empty when the account can go. */
  blockers: z.array(
    z.strictObject({
      reason: z.enum(['company', 'organization', 'account', 'family']),
      name: z.string(),
    }),
  ),
  /** Accounts that go along, because nobody else is in them. */
  goesAlong: z.array(z.string()),
  deletionDays: z.number().int(),
});
export type DataOverview = z.infer<typeof dataOverviewSchema>;

export const dataDownloadSchema = z.strictObject({ url: z.url() });
export type DataDownload = z.infer<typeof dataDownloadSchema>;

/** What a family sees of somebody of the company who looked along. */
export const supportVisitSchema = z.strictObject({
  id: z.uuid(),
  operatorName: z.string(),
  reason: z.string(),
  startedAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  active: z.boolean(),
});
export type SupportVisit = z.infer<typeof supportVisitSchema>;
export const supportVisitPageSchema = page(supportVisitSchema);
export type SupportVisitPage = z.infer<typeof supportVisitPageSchema>;
