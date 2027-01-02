import { z } from 'zod';
import { versionSchema } from './families.js';
import { localeSchema } from './identity.js';
import { page, pageQuerySchema } from './tenancy.js';

const publicationTypeSchema = z.enum(['gazette', 'yearbook', 'special']);
const groupingSchema = z.enum(['month', 'topic']);
/** Fits on the front page in a large letter. */
const titleSchema = z.string().trim().min(1).max(60);

const DAY = 24 * 60 * 60 * 1_000;

export const createEditionRequestSchema = z
  .object({
    /** One recipient. Each of them gets an edition of their own, in their own language. */
    recipientId: z.uuid(),
    publicationType: publicationTypeSchema,
    /** Both days included, in the time zone of the family. */
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    /** By default the language of the recipient. */
    locale: localeSchema.optional(),
    /** By default the name of the family, or the year on a yearbook. */
    title: titleSchema.optional(),
    grouping: groupingSchema.default('month'),
  })
  .refine(
    ({ periodStart, periodEnd }) => {
      const days = (Date.parse(periodEnd) - Date.parse(periodStart)) / DAY;
      return days >= 0 && days <= 366;
    },
    { path: ['periodEnd'], message: 'has to be at most a year after periodStart' },
  );
export type CreateEditionRequest = z.input<typeof createEditionRequestSchema>;
export type CreateEdition = z.output<typeof createEditionRequestSchema>;

/** Composing can change these at the same time. */
export const composeEditionRequestSchema = z.object({
  title: titleSchema.nullable().optional(),
  grouping: groupingSchema.optional(),
});
export type ComposeEditionRequest = z.infer<typeof composeEditionRequestSchema>;

/** Says which pages the person was looking at, so nobody approves what they never saw. */
export const approveEditionRequestSchema = z.object({ updatedAt: versionSchema });
export type ApproveEditionRequest = z.infer<typeof approveEditionRequestSchema>;

export const editionQuerySchema = pageQuerySchema.extend({ recipientId: z.uuid().optional() });
export type EditionQuery = z.infer<typeof editionQuerySchema>;

export const editionIssueSchema = z.strictObject({
  code: z.enum([
    'photo_missing',
    'photo_low_resolution',
    'text_outside_safe_area',
    'text_overflow',
    'not_translated',
    'unsupported_characters',
  ]),
  /** With an `error` the edition cannot be approved; a `warning` is for a person to judge. */
  severity: z.enum(['warning', 'error']),
  page: z.number().int(),
  messageId: z.uuid().nullable(),
  mediaId: z.uuid().nullable(),
  /** How sharp a photo is at this size on paper. */
  dpi: z.number().int().nullable(),
});
export type EditionIssue = z.infer<typeof editionIssueSchema>;

export const editionSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid(),
  recipient: z.strictObject({ id: z.uuid(), displayName: z.string() }),
  publicationType: publicationTypeSchema,
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  locale: z.string(),
  title: z.string().nullable(),
  grouping: groupingSchema,
  /** Composing again or reopening makes the next version, with an id of its own. */
  version: z.number().int(),
  status: z.enum([
    'draft',
    'composing',
    'review',
    'approved',
    'rendered',
    'queued_for_print',
    'printing',
    'shipped',
    'delivered',
    'failed',
    'cancelled',
  ]),
  failure: z.enum(['unavailable', 'invalid']).nullable(),
  messageCount: z.number().int(),
  /** Null until the pages are made. */
  pageCount: z.number().int().nullable(),
  /** The front page as a picture, behind a short-lived address. */
  coverUrl: z.url().nullable(),
  composedAt: z.iso.datetime().nullable(),
  approvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  canCompose: z.boolean(),
  canCancel: z.boolean(),
  canApprove: z.boolean(),
  canRender: z.boolean(),
  canReopen: z.boolean(),
  /** A printed copy can be ordered. */
  canPrint: z.boolean(),
});
export type Edition = z.infer<typeof editionSchema>;
export const editionPageSchema = page(editionSchema);
export type EditionPage = z.infer<typeof editionPageSchema>;

export const editionDetailSchema = editionSchema.extend({
  issues: z.array(editionIssueSchema),
  /** A message in it was changed or taken back since. It has to be composed again first. */
  outdated: z.boolean(),
  /** Messages in the same days that came after composing. */
  newMessageCount: z.number().int(),
});
export type EditionDetail = z.infer<typeof editionDetailSchema>;

/** Short-lived addresses, only for who may see them. */
export const editionPreviewSchema = z.strictObject({
  url: z.url(),
  pages: z.array(
    z.strictObject({
      number: z.number().int(),
      url: z.url(),
      /** Whether the messages on this page also fit in another arrangement. */
      canArrange: z.boolean(),
    }),
  ),
});
export type EditionPreview = z.infer<typeof editionPreviewSchema>;

export const digitalEditionSchema = z.strictObject({
  url: z.url(),
  pageCount: z.number().int(),
  sizeBytes: z.number().int(),
  checksumSha256: z.string(),
  pages: z.array(z.strictObject({ number: z.number().int(), url: z.url() })),
  /** The words on those pages, for who reads them larger or has them read aloud. Oldest first. */
  articles: z.array(
    z.strictObject({
      id: z.uuid(),
      authorName: z.string(),
      date: z.iso.date(),
      text: z.string(),
      locale: z.string(),
    }),
  ),
});
export type DigitalEdition = z.infer<typeof digitalEditionSchema>;

/** In the order in which a person sees them. */
export const pageArrangements = ['wall', 'mixed', 'down', 'large', 'reading'] as const;
const pageArrangementSchema = z.enum(pageArrangements);
export type PageArrangement = z.infer<typeof pageArrangementSchema>;

const place = { x: z.number(), y: z.number(), w: z.number() };
/** A page in flat shapes, in millimetres from its top left corner. */
const pageSketchSchema = z.strictObject({
  ground: z.string(),
  shapes: z.array(z.strictObject({ ...place, h: z.number(), color: z.string() })),
  photos: z.array(z.strictObject({ ...place, h: z.number(), mediaId: z.uuid() })),
  texts: z.array(
    z.strictObject({
      /** `y` is the line that the letters stand on. */
      ...place,
      text: z.string(),
      size: z.number(),
      color: z.string(),
      large: z.boolean(),
    }),
  ),
});
export type PageSketch = z.infer<typeof pageSketchSchema>;

/** What a page looks like now, and in every other arrangement that fits. */
export const editionPageArrangementsSchema = z.strictObject({
  page: z.number().int(),
  pageCount: z.number().int(),
  widthMm: z.number(),
  heightMm: z.number(),
  photoCount: z.number().int(),
  arrangement: pageArrangementSchema,
  /** What the gazette takes when nobody chooses. */
  automatic: pageArrangementSchema,
  options: z.array(
    z.strictObject({ arrangement: pageArrangementSchema, sketch: pageSketchSchema }),
  ),
  /** Short-lived addresses of the photos in the sketches. */
  photos: z.array(z.strictObject({ mediaId: z.uuid(), url: z.url() })),
});
export type EditionPageArrangements = z.infer<typeof editionPageArrangementsSchema>;

/** Null lets the gazette choose again. `updatedAt` says which pages the person was looking at. */
export const arrangePageRequestSchema = z.object({
  arrangement: pageArrangementSchema.nullable(),
  updatedAt: versionSchema,
});
export type ArrangePageRequest = z.infer<typeof arrangePageRequestSchema>;
