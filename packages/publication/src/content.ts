import { editionGroupings, layoutTemplates, publicationTypes } from '@fgos/domain';
import { z } from 'zod';

const photoSchema = z.strictObject({
  mediaId: z.uuid(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type ContentPhoto = z.infer<typeof photoSchema>;

const messageSchema = z.strictObject({
  id: z.uuid(),
  authorName: z.string(),
  messageType: z.enum(['family_update', 'birthday', 'memory', 'pet']),
  /** The day it was shown to the family, in the time zone of the family. */
  date: z.iso.date(),
  /** What is printed: the message itself or its approved translation. */
  text: z.string(),
  textLocale: z.string(),
  /** The words of the author, when `text` is a translation. */
  original: z.strictObject({ text: z.string(), locale: z.string() }).nullable(),
  photos: z.array(photoSchema),
});
export type ContentMessage = z.infer<typeof messageSchema>;

const birthdaySchema = z.strictObject({
  name: z.string(),
  date: z.iso.date(),
  /** How old somebody gets, when the family told the year. */
  age: z.number().int().positive().nullable(),
});
export type ContentBirthday = z.infer<typeof birthdaySchema>;

/**
 * Everything an edition says, copied out of the database when it is composed. Nothing that happens
 * to a message afterwards changes it.
 */
export const contentSnapshotSchema = z.strictObject({
  schema: z.literal(1),
  publicationType: z.enum(publicationTypes),
  title: z.string().nullable(),
  locale: z.string(),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  familyName: z.string(),
  recipientName: z.string(),
  grouping: z.enum(editionGroupings),
  /** Oldest first. */
  messages: z.array(messageSchema).min(1),
  /**
   * In the order of the calendar. Editions from before the family kept birthdays have none, and so
   * do snapshots that were stored then.
   */
  birthdays: z.array(birthdaySchema).default([]),
  /** The layout suggestions that someone accepted. */
  choices: z.strictObject({
    template: z.enum(layoutTemplates),
    /** Ids of messages that start a page together, or null to fill the pages in order. */
    pages: z.array(z.array(z.uuid())).nullable(),
    headline: z.strictObject({ messageId: z.uuid(), text: z.string() }).nullable(),
    crops: z.array(z.strictObject({ mediaId: z.uuid(), focusX: z.number(), focusY: z.number() })),
  }),
});
export type ContentSnapshot = z.infer<typeof contentSnapshotSchema>;
