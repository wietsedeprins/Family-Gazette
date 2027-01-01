import { z } from 'zod';
import { messageSchema } from './content.js';
import { versionSchema } from './families.js';
import { localeSchema } from './identity.js';
import { page, pageQuerySchema } from './tenancy.js';

const unique = (ids: string[]) => new Set(ids).size === ids.length;
const jobStatusSchema = z.enum(['queued', 'ready', 'failed']);

/** An original can have 5000 characters, and some languages need more room. */
export const translationMaxLength = 10_000;

export const requestTranslationsSchema = z.object({
  targetLocales: z.array(localeSchema).min(1).max(4).refine(unique, 'names a language twice'),
  /** Makes a new version, also when there is a translation that still fits. */
  again: z.boolean().default(false),
});
export type RequestTranslations = z.infer<typeof requestTranslationsSchema>;

export const translationSchema = z.strictObject({
  id: z.uuid(),
  messageId: z.uuid(),
  locale: z.string(),
  version: z.number().int(),
  status: jobStatusSchema,
  /** Why it failed. Asking again tries again. */
  failure: z.enum(['unavailable', 'disabled', 'budget', 'gone']).nullable(),
  /** `machine` until a person changed it (`reviewed`) or agreed with it (`approved`). */
  reviewStatus: z.enum(['machine', 'reviewed', 'approved']),
  /** Null until it is ready. */
  body: z.string().nullable(),
  sourceLocale: z.string(),
  /** The message changed after this was made. */
  outdated: z.boolean(),
  provider: z.string().nullable(),
  providerVersion: z.string().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  reviewedAt: z.iso.datetime().nullable(),
  reviewerName: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export type Translation = z.infer<typeof translationSchema>;
/** The latest version for each language. */
export const translationListSchema = z.strictObject({ items: z.array(translationSchema) });
export type TranslationList = z.infer<typeof translationListSchema>;

export const updateTranslationRequestSchema = z.object({
  updatedAt: versionSchema,
  body: z.string().trim().min(1).max(translationMaxLength),
});
export type UpdateTranslationRequest = z.infer<typeof updateTranslationRequestSchema>;

/** Says which text the person was looking at, so nobody approves words they never saw. */
export const reviewTranslationRequestSchema = z.object({ updatedAt: versionSchema });
export type ReviewTranslationRequest = z.infer<typeof reviewTranslationRequestSchema>;

export const translationOverviewQuerySchema = pageQuerySchema.extend({ locale: localeSchema });
export type TranslationOverviewQuery = z.infer<typeof translationOverviewQuerySchema>;

/** The messages of the feed, each with its latest translation in one language. */
export const translatedMessageSchema = z.strictObject({
  message: messageSchema,
  translation: translationSchema.nullable(),
});
export type TranslatedMessage = z.infer<typeof translatedMessageSchema>;
export const translationOverviewSchema = page(translatedMessageSchema);
export type TranslationOverview = z.infer<typeof translationOverviewSchema>;

/** The setting of the account behind a family, for whoever writes in that family. */
export const assistanceSettingsSchema = z.strictObject({
  tenantId: z.uuid(),
  externalAiEnabled: z.boolean(),
  canChange: z.boolean(),
});
export type AssistanceSettings = z.infer<typeof assistanceSettingsSchema>;

const DAY = 24 * 60 * 60 * 1_000;

export const requestLayoutSchema = z
  .object({
    recipientId: z.uuid(),
    /** Both days included, in the time zone of the family. */
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
  })
  .refine(
    ({ periodStart, periodEnd }) => {
      const days = (Date.parse(periodEnd) - Date.parse(periodStart)) / DAY;
      return days >= 0 && days <= 366;
    },
    { path: ['periodEnd'], message: 'has to be at most a year after periodStart' },
  );
export type RequestLayout = z.infer<typeof requestLayoutSchema>;

export const layoutQuerySchema = z.object({ recipientId: z.uuid() });
export type LayoutQuery = z.infer<typeof layoutQuerySchema>;

const share = z.number().min(0).max(1);

export const layoutProposalSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('template'),
    template: z.enum(['photo_first', 'text_first', 'even']),
  }),
  z.strictObject({ kind: z.literal('grouping'), pages: z.array(z.array(z.uuid())) }),
  z.strictObject({
    kind: z.literal('crop'),
    messageId: z.uuid(),
    mediaId: z.uuid(),
    focusX: share,
    focusY: share,
  }),
  /** Words in a row from the message, or from its approved translation. */
  z.strictObject({ kind: z.literal('headline'), messageId: z.uuid(), text: z.string() }),
]);
export type LayoutProposal = z.infer<typeof layoutProposalSchema>;

export const layoutSuggestionSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(['pending', 'accepted', 'rejected']),
  decidedAt: z.iso.datetime().nullable(),
  proposal: layoutProposalSchema,
});
export type LayoutSuggestion = z.infer<typeof layoutSuggestionSchema>;

export const layoutRunSchema = z.strictObject({
  id: z.uuid(),
  recipientId: z.uuid(),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  locale: z.string(),
  status: jobStatusSchema,
  failure: z.enum(['unavailable', 'gone']).nullable(),
  /** Messages were added, changed or taken away since. Nothing can be decided any more. */
  outdated: z.boolean(),
  /** `rules` when nothing left the product. */
  provider: z.string().nullable(),
  messageIds: z.array(z.uuid()),
  suggestions: z.array(layoutSuggestionSchema),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});
export type LayoutRun = z.infer<typeof layoutRunSchema>;
/** The latest run for a recipient, or null. */
export const latestLayoutRunSchema = z.strictObject({ run: layoutRunSchema.nullable() });
export type LatestLayoutRun = z.infer<typeof latestLayoutRunSchema>;
