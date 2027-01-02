import { readFileSync } from 'node:fs';
import { z } from 'zod';

const minor = z.number().int().min(100).max(1_000_000);
const entitlements = z.strictObject({
  recipients: z.number().int().min(1).max(200),
  imagesPerMessage: z.number().int().min(1).max(100),
  messagesPerMonth: z.number().int().min(1).nullable(),
  gazettesPerMonth: z.number().int().min(1).max(31),
  publicationTypes: z.array(z.enum(['gazette', 'yearbook', 'special'])).min(1),
  printsPerMonth: z.number().int().min(0).max(1_000),
});

const catalogueSchema = z
  .strictObject({
    currency: z.literal('EUR'),
    vat: z.strictObject({
      country: z.string().regex(/^[A-Z]{2}$/),
      rateBasisPoints: z.number().int().min(0).max(5_000),
    }),
    giftMonths: z.array(z.number().int().min(1).max(36)).min(1),
    giftValidMonths: z.number().int().min(1).max(120),
    free: entitlements,
    plans: z
      .array(
        z.strictObject({
          code: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/),
          name: z.string().min(1).max(40),
          description: z.string().min(1).max(200),
          monthMinor: minor,
          yearMinor: minor,
          giftable: z.boolean(),
          entitlements,
        }),
      )
      .min(1)
      .max(6),
  })
  .refine(({ plans }) => new Set(plans.map(({ code }) => code)).size === plans.length, {
    path: ['plans'],
    message: 'has the same code twice',
  });
export type Catalogue = z.infer<typeof catalogueSchema>;

/**
 * The prices are examples until the business decides. `PLANS_FILE` replaces all of this without a
 * new build. A code stays what it is, because subscriptions point to it.
 */
export const defaultCatalogue: Catalogue = {
  currency: 'EUR',
  // To be reviewed before production; see docs/BILLING.md.
  vat: { country: 'BE', rateBasisPoints: 2_100 },
  giftMonths: [3, 6, 12],
  giftValidMonths: 12,
  free: {
    recipients: 1,
    imagesPerMessage: 3,
    messagesPerMonth: 20,
    gazettesPerMonth: 1,
    publicationTypes: ['gazette'],
    printsPerMonth: 0,
  },
  plans: [
    {
      code: 'digitaal',
      name: 'Digitaal',
      description: 'Voor wie graag op een scherm leest.',
      monthMinor: 495,
      yearMinor: 4_950,
      giftable: false,
      entitlements: {
        recipients: 3,
        imagesPerMessage: 5,
        messagesPerMonth: 100,
        gazettesPerMonth: 1,
        publicationTypes: ['gazette'],
        printsPerMonth: 0,
      },
    },
    {
      code: 'op-papier',
      name: 'Op papier',
      description: 'Elke maand een krant in de bus.',
      monthMinor: 1_295,
      yearMinor: 12_950,
      giftable: true,
      entitlements: {
        recipients: 4,
        imagesPerMessage: 10,
        messagesPerMonth: null,
        gazettesPerMonth: 1,
        publicationTypes: ['gazette', 'special'],
        printsPerMonth: 1,
      },
    },
    {
      code: 'hele-familie',
      name: 'Hele familie',
      description: 'Oma, opa en tante Mia tegelijk.',
      monthMinor: 2_495,
      yearMinor: 24_950,
      giftable: true,
      entitlements: {
        recipients: 14,
        imagesPerMessage: 20,
        messagesPerMonth: null,
        gazettesPerMonth: 2,
        publicationTypes: ['gazette', 'yearbook', 'special'],
        printsPerMonth: 8,
      },
    },
  ],
};

/** Stops at start-up when the file is wrong, so nobody ever pays a wrong price. */
export function readCatalogue(path: string | undefined): Catalogue {
  if (!path) return defaultCatalogue;
  let content: unknown;
  try {
    content = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error('PLANS_FILE: cannot be read as JSON');
  }
  const result = catalogueSchema.safeParse(content);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`);
  throw new Error(`PLANS_FILE: is not a list of plans\n${problems.join('\n')}`);
}
