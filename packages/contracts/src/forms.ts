import { z, type ZodType } from 'zod';
import {
  createRecipientRequestSchema,
  deliveryModeSchema,
  type DeliveryMode,
  type FamilyRole,
  type Recipient,
} from './families.js';
import type { TenantRole } from './tenancy.js';

/** Dutch texts that the website and the app both show. */
const fieldMessages: Record<string, string> = {
  displayName: 'Vul je naam in, hoogstens 80 tekens.',
  email: 'Vul een geldig e-mailadres in, zoals lotte@voorbeeld.be.',
  password: 'Kies een wachtwoord van 12 tot 128 tekens.',
  name: 'Vul een naam in, hoogstens 120 tekens.',
  type: 'Kies voor wie de brievenbus is.',
  role: 'Kies wat deze persoon mag doen.',
  postalName: 'Gebruik hoogstens 120 tekens.',
  line1: 'Vul de straat en het nummer in.',
  postalCode: 'Vul een geldige postcode in.',
  city: 'Vul de gemeente in.',
};

export type FieldErrors = Record<string, string>;

export type FormCheck<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors };

/** Checks a form with the same schema as the API, and says per field what to change. */
export function checkForm<T>(
  schema: ZodType<T>,
  values: unknown,
  own: Record<string, string> = {},
): FormCheck<T> {
  const result = schema.safeParse(values);
  if (result.success) return { ok: true, data: result.data };
  const fields = result.error.issues.map((issue) => String(issue.path[0]));
  return {
    ok: false,
    errors: Object.fromEntries(
      fields.map((field) => [field, own[field] ?? fieldMessages[field] ?? 'Kijk dit veld na.']),
    ),
  };
}

const problems: Record<number, string> = {
  401: 'Dit e-mailadres en wachtwoord horen niet bij elkaar.',
  403: 'Dit kan alleen een beheerder van de familie.',
  404: 'Dit bestaat niet meer. Ga terug en kijk opnieuw.',
  409: 'Dit e-mailadres heeft al een account. Log in met je wachtwoord.',
  429: 'Dat waren veel pogingen na elkaar. Wacht een kwartier en probeer opnieuw.',
};

/**
 * What to tell someone when the API refuses; `undefined` stands for no answer at all. A form can
 * say what a status means in its own case.
 */
export function describeProblem(
  status: number | undefined,
  own: Record<number, string> = {},
): string {
  const known = status === undefined ? undefined : (own[status] ?? problems[status]);
  return known ?? 'We raken even niet bij het postkantoor. Probeer het straks opnieuw.';
}

export const changedElsewhere =
  'Iemand anders heeft dit net gewijzigd. Ga terug, open het opnieuw en pas het dan aan.';
export const lastAdmin =
  'Een familie heeft altijd een beheerder nodig. Maak eerst iemand anders beheerder.';
export const alreadyInvited =
  'Deze persoon hoort al bij de familie of heeft al een uitnodiging. Die kun je opnieuw sturen.';

export const roleDescriptions: Record<TenantRole, string> = {
  owner: 'Jij beheert de krant',
  admin: 'Jij helpt beheren',
  editor: 'Jij stelt de krant mee samen',
  member: 'Jij schrijft mee',
  viewer: 'Jij leest mee',
  care_staff: 'Zorgteam',
};

export const familyRoleDescriptions: Record<FamilyRole, string> = {
  family_admin: 'Beheert de krant',
  editor: 'Stelt mee samen',
  contributor: 'Schrijft mee',
  reader: 'Leest mee',
};

/** The same, said to the person who has the role. */
export const ownFamilyRoleDescriptions: Record<FamilyRole, string> = {
  family_admin: 'Jij beheert de krant',
  editor: 'Jij stelt de krant mee samen',
  contributor: 'Jij schrijft mee',
  reader: 'Jij leest mee',
};

/** What each role may do, for whoever hands it out. The usual role comes first. */
export const familyRoleOptions: { value: FamilyRole; label: string }[] = [
  { value: 'contributor', label: 'Schrijft mee' },
  { value: 'reader', label: 'Leest alleen mee' },
  { value: 'editor', label: 'Stelt mee samen, en ziet de adressen' },
  { value: 'family_admin', label: 'Beheert de krant, de leden en de adressen' },
];

export const deliveryModeLabels: Record<DeliveryMode, string> = {
  print: 'Papier',
  digital: 'Digitaal',
  both: 'Allebei',
};

/** The same within a sentence, such as "Frans, papier en digitaal". */
export const deliveryModeTexts: Record<DeliveryMode, string> = {
  print: 'op papier',
  digital: 'digitaal',
  both: 'papier en digitaal',
};

export const localeLabels: Record<string, string> = {
  'nl-BE': 'Nederlands',
  'fr-BE': 'Frans',
  'de-BE': 'Duits',
  'en-GB': 'Engels',
};

/** Where gazettes can be addressed to from a form; the API accepts every country. */
export const countryLabels: Record<string, string> = {
  BE: 'België',
  NL: 'Nederland',
  FR: 'Frankrijk',
  LU: 'Luxemburg',
  DE: 'Duitsland',
  GB: 'Verenigd Koninkrijk',
  ES: 'Spanje',
  IT: 'Italië',
  PT: 'Portugal',
  CH: 'Zwitserland',
  US: 'Verenigde Staten',
  CA: 'Canada',
};

/** A form has one text per field; the API has an address as a whole, or none. */
const recipientFormSchema = z
  .object({
    displayName: z.string().default(''),
    postalName: z.string().default(''),
    line1: z.string().default(''),
    line2: z.string().default(''),
    postalCode: z.string().default(''),
    city: z.string().default(''),
    region: z.string().default(''),
    countryCode: z.string().default('BE'),
    locale: z.string().default('nl-BE'),
    deliveryMode: deliveryModeSchema.default('print'),
  })
  .transform((form, ctx) => {
    const { line1, line2, postalCode, city, region, countryCode, ...person } = form;
    const started = [line1, postalCode, city].some((text) => text.trim() !== '');
    const address =
      form.deliveryMode === 'digital' && !started
        ? null
        : { line1, line2, postalCode, city, region, countryCode };
    const { displayName, postalName, locale, deliveryMode } = person;
    const request = {
      displayName,
      postalName: postalName.trim() || null,
      address,
      locale,
      deliveryMode,
    };
    const result = createRecipientRequestSchema.safeParse(request);
    if (!result.success) {
      for (const { path, message } of result.error.issues) {
        ctx.addIssue({ code: 'custom', path: path.slice(-1), message });
      }
      return z.NEVER;
    }
    // Without the e-mail address, which this form does not show and so must not change.
    const checked = {
      displayName: result.data.displayName,
      postalName: result.data.postalName,
      address: result.data.address,
      locale: result.data.locale,
      deliveryMode: result.data.deliveryMode,
    };
    return checked;
  });

/** Checks the form of a recipient: someone else's name, so not "je naam". */
export const checkRecipientForm = (values: unknown) =>
  checkForm(recipientFormSchema, values, { displayName: 'Vul een naam in, hoogstens 80 tekens.' });

/** The values with which the form of an existing recipient starts. */
export function recipientFormValues(recipient: Recipient): Record<string, string> {
  const { displayName, postalName, address, locale, deliveryMode } = recipient;
  return {
    displayName,
    postalName: postalName ?? '',
    ...(address ?? {}),
    locale,
    deliveryMode,
  };
}

/** How many days an invitation still works; 0 once it has expired. */
export function daysLeft(expiresAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000));
}

export function describeExpiry(expiresAt: string, now = Date.now()): string {
  const days = daysLeft(expiresAt, now);
  if (days === 0) return 'De uitnodiging is verlopen';
  return `Uitgenodigd, nog ${days} ${days === 1 ? 'dag' : 'dagen'} geldig`;
}
