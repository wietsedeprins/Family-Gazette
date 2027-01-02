import { z } from 'zod';
import { issueSchema } from './inspect.js';

/** What was found in a finished file. Kept with the file, and never changed. */
export const documentReportSchema = z.strictObject({
  schema: z.literal(1),
  template: z.string(),
  issues: z.array(issueSchema),
  checks: z.strictObject({
    pageCount: z.number().int(),
    /** Of every sheet, with the bleed if there is any. */
    pageWidthMm: z.number(),
    pageHeightMm: z.number(),
    bleedMm: z.number(),
    fontsEmbedded: z.literal(true),
    colorSpace: z.literal('sRGB'),
    /** No file is checked against PDF/X or PDF/A yet, so none claims to be one. */
    pdfStandard: z.null(),
  }),
});
export type DocumentReport = z.infer<typeof documentReportSchema>;
