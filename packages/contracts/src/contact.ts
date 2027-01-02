import { z } from 'zod';
import { checkForm } from './forms.js';
import { emailSchema } from './identity.js';

export const contactTopicSchema = z.enum(['gazette', 'order', 'own-data', 'care-home', 'other']);
export type ContactTopic = z.infer<typeof contactTopicSchema>;

/** A question of anybody, with or without an account. */
export const contactRequestSchema = z.strictObject({
  topic: contactTopicSchema,
  name: z.string().trim().min(1).max(80),
  email: emailSchema,
  message: z.string().trim().min(10).max(4_000),
});
export type ContactRequest = z.infer<typeof contactRequestSchema>;

/** Who is behind Family Gazette. `null` is not filled in yet, and a page has to show that. */
export const companySchema = z.strictObject({
  name: z.string().nullable(),
  address: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  vatNumber: z.string().nullable(),
});
export type Company = z.infer<typeof companySchema>;

export const contactTopicLabels: Record<ContactTopic, string> = {
  gazette: 'Een vraag over de krant',
  order: 'Een bestelling of betaling',
  'own-data': 'Mijn gegevens',
  'care-home': 'Een woonzorgcentrum',
  other: 'Iets anders',
};

export const checkContactForm = (values: unknown) =>
  checkForm(contactRequestSchema, values, {
    topic: 'Kies waarover het gaat.',
    name: 'Vul je naam in, hoogstens 80 tekens.',
    message: 'Schrijf je vraag op, in 10 tot 4000 tekens.',
  });

/** What the form says when the API refuses it. */
export const contactProblems: Record<number, string> = {
  429: 'Je stuurde al veel berichten na elkaar. Wacht een uur en probeer opnieuw.',
};
