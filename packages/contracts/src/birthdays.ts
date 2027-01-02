import { z } from 'zod';
import { versionSchema } from './families.js';
import { page } from './tenancy.js';

const yearSchema = z.number().int().min(1880).nullable();
const birthdayFields = {
  name: z.string().trim().min(1).max(80),
  day: z.number().int().min(1).max(31),
  month: z.number().int().min(1).max(12),
};

/** Without a year, 29 February is a day that exists. */
const exists = ({ day, month, year }: { day: number; month: number; year: number | null }) =>
  day <= new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate();
const dayProblem = { path: ['day'], message: 'does not exist in this month' };
const isPast = ({ year }: { year: number | null }) =>
  year === null || year <= new Date().getFullYear();
const yearProblem = { path: ['year'], message: 'has to come yet' };

export const createBirthdayRequestSchema = z
  .object({
    ...birthdayFields,
    /** Without it the gazette tells the day and not the age. */
    year: yearSchema.default(null),
  })
  .refine(exists, dayProblem)
  .refine(isPast, yearProblem);
export type CreateBirthdayRequest = z.infer<typeof createBirthdayRequestSchema>;

/** The whole date at once, because one part of it can make a day that does not exist. */
export const updateBirthdayRequestSchema = z
  .object({ updatedAt: versionSchema, ...birthdayFields, year: yearSchema })
  .refine(exists, dayProblem)
  .refine(isPast, yearProblem);
export type UpdateBirthdayRequest = z.infer<typeof updateBirthdayRequestSchema>;

export const birthdaySchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid(),
  name: z.string(),
  day: z.number().int(),
  month: z.number().int(),
  year: z.number().int().nullable(),
  /** The next time, in the time zone of the family. Today counts. */
  next: z.strictObject({ date: z.iso.date(), age: z.number().int().nullable() }),
  updatedAt: z.iso.datetime(),
});
export type Birthday = z.infer<typeof birthdaySchema>;
/** In the order of the calendar, from today on. */
export const birthdayPageSchema = page(birthdaySchema);
export type BirthdayPage = z.infer<typeof birthdayPageSchema>;

/** The day on which the gazette of now closes. */
export const closingSchema = z.strictObject({
  /** Null when the family has no closing day. */
  closing: z
    .strictObject({
      closesOn: z.iso.date(),
      /** 0 on the day itself. */
      daysLeft: z.number().int().min(0),
      /** How many messages hang on the line for this gazette. */
      messages: z.number().int().min(0),
      wroteMyself: z.boolean(),
      /** Of whom the gazette is, or null when nobody gets one: then no bell has to ring. */
      gazetteName: z.string().nullable(),
      /** The days on which the next ones close, so a phone can plan ahead. */
      later: z.array(z.iso.date()),
    })
    .nullable(),
  /** Whether the person who asks gets a mail before it closes. */
  mailMe: z.boolean(),
});
export type FamilyClosing = z.infer<typeof closingSchema>;

export const updateClosingMailRequestSchema = z.object({ mailMe: z.boolean() });
export type UpdateClosingMailRequest = z.infer<typeof updateClosingMailRequestSchema>;
