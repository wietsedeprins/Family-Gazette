import { z } from 'zod';

/** All sizes are millimetres from the top left corner of the finished page. */
const rect = { x: z.number(), y: z.number(), w: z.number(), h: z.number() };
export const rectSchema = z.strictObject(rect);
export type Rect = z.infer<typeof rectSchema>;

export const textStyles = [
  'lead',
  'feature',
  'story',
  'headline',
  'body',
  'original',
  'byline',
] as const;
export type TextStyle = (typeof textStyles)[number];

const photoSchema = z.strictObject({
  ...rect,
  mediaId: z.uuid(),
  /** The point that stays in view when the photo is cut, from 0 to 1. */
  focusX: z.number(),
  focusY: z.number(),
  /** What hangs around a photo that is shown whole. Absent where a photo fills its place. */
  frame: rectSchema.optional(),
});
export type PlacedPhoto = z.infer<typeof photoSchema>;

const lineSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  style: z.enum(textStyles),
  text: z.string(),
  /** Only when it differs from the language of the edition. */
  lang: z.string().optional(),
});
export type PlacedLine = z.infer<typeof lineSchema>;

const cardSchema = z.strictObject({
  ...rect,
  messageId: z.uuid(),
  /** 0 for the start of a message, 1 and up where it goes on. */
  part: z.number().int(),
  /** Counts the cards, so a design can vary their colour. */
  tone: z.number().int(),
  /** Words alone, on paper of their own in a frame. */
  poster: z.literal(true).optional(),
  photos: z.array(photoSchema),
  lines: z.array(lineSchema),
});
export type Card = z.infer<typeof cardSchema>;

const birthdaySchema = z.strictObject({
  title: z.string(),
  when: z.string(),
  candles: z.number().int(),
});
export type PlacedBirthday = z.infer<typeof birthdaySchema>;

const bellSchema = z.strictObject({ when: z.string(), title: z.string() });
export type PlacedBell = z.infer<typeof bellSchema>;

/** The arrangements of a page, in the order in which a person sees them. */
export const arrangements = ['wall', 'mixed', 'down', 'large', 'reading'] as const;
export type Arrangement = (typeof arrangements)[number];
const arrangementSchema = z.enum(arrangements);

const hangingSchema = z.strictObject({
  arrangement: arrangementSchema,
  /** What the gazette itself would take. */
  automatic: arrangementSchema,
  /** All that fit what is on this page, the one that is used included. */
  options: z.array(arrangementSchema).min(1),
  /** Of the wall, and where its panelling starts. Absent on the front page. */
  wall: z
    .strictObject({
      color: z.enum(['green', 'blue', 'apricot', 'sky']),
      panel: z.number().nullable(),
    })
    .optional(),
});
export type Hanging = z.infer<typeof hangingSchema>;

const pageSchema = z.strictObject({
  number: z.number().int(),
  kind: z.enum([
    'front',
    'stories',
    'cover',
    'contents',
    'notes',
    'darkroom',
    'birthdays',
    'belfry',
    'colophon',
    'wall',
  ]),
  /** On the first page of a chapter: its name and words quoted from it. */
  chapter: z.strictObject({ title: z.string(), headline: z.string().nullable() }).nullable(),
  cards: z.array(cardSchema),
  /** Photos that the design places, on the cover. */
  photos: z.array(photoSchema),
  entries: z.array(
    z.strictObject({ title: z.string(), headline: z.string().nullable(), page: z.number().int() }),
  ),
  /** The first one has the large cake. Absent on every other kind of page. */
  birthdays: z
    .strictObject({ first: birthdaySchema.nullable(), others: z.array(birthdaySchema) })
    .optional(),
  /** What is coming, each with a bell of its own. Only in the belfry. */
  bells: z.array(bellSchema).min(1).optional(),
  /** How the messages hang. Only on pages of a design that shows photos whole. */
  hanging: hangingSchema.optional(),
  /** What stays empty below the cards, for a drawing. */
  rest: rectSchema.nullable(),
});
export type Page = z.infer<typeof pageSchema>;

export const layoutSnapshotSchema = z.strictObject({
  schema: z.literal(1),
  template: z.strictObject({ name: z.string(), version: z.number().int() }),
  spec: z.strictObject({
    trimWidthMm: z.number(),
    trimHeightMm: z.number(),
    bleedMm: z.number(),
    safeAreaMm: z.number(),
    pageMultiple: z.number().int(),
  }),
  locale: z.string(),
  /** The words around the messages, in the language of the edition. */
  words: z.strictObject({
    title: z.string(),
    period: z.string(),
    from: z.string(),
    contents: z.string(),
    notes: z.string(),
    /** Above the page with photos. Absent in editions from before that page. */
    darkroom: z.strictObject({ title: z.string(), from: z.string() }).optional(),
    /** Above the birthdays. Absent when there are none. */
    birthdays: z.strictObject({ title: z.string(), from: z.string() }).optional(),
    /** Around the bells. Absent when nothing is coming. */
    belfry: z
      .strictObject({ title: z.string(), question: z.string(), text: z.string() })
      .optional(),
    /** On the last page. Absent in a yearbook and in editions from before that page. */
    colophon: z
      .strictObject({
        title: z.string(),
        mat: z.string(),
        contact: z.strictObject({
          title: z.string(),
          phone: z.string().nullable(),
          text: z.string(),
        }),
        publisher: z
          .strictObject({ label: z.string(), name: z.string(), address: z.string() })
          .nullable(),
        makers: z.strictObject({
          title: z.string(),
          rows: z.array(z.strictObject({ label: z.string(), text: z.string() })),
        }),
        privacy: z.strictObject({ title: z.string(), text: z.string() }),
      })
      .optional(),
  }),
  pages: z.array(pageSchema).min(1),
});
export type LayoutSnapshot = z.infer<typeof layoutSnapshotSchema>;
