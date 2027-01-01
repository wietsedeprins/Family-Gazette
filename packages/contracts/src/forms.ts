import type { ZodType } from 'zod';
import type { TenantRole } from './tenancy.js';

/** Dutch texts that the website and the app both show. */
const fieldMessages: Record<string, string> = {
  displayName: 'Vul je naam in, hoogstens 80 tekens.',
  email: 'Vul een geldig e-mailadres in, zoals lotte@voorbeeld.be.',
  password: 'Kies een wachtwoord van 12 tot 128 tekens.',
  name: 'Vul een naam in, hoogstens 120 tekens.',
  type: 'Kies voor wie de brievenbus is.',
};

export type FieldErrors = Record<string, string>;

export type FormCheck<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors };

/** Checks a form with the same schema as the API, and says per field what to change. */
export function checkForm<T>(schema: ZodType<T>, values: unknown): FormCheck<T> {
  const result = schema.safeParse(values);
  if (result.success) return { ok: true, data: result.data };
  const fields = result.error.issues.map((issue) => String(issue.path[0]));
  return {
    ok: false,
    errors: Object.fromEntries(
      fields.map((field) => [field, fieldMessages[field] ?? 'Kijk dit veld na.']),
    ),
  };
}

/** What to tell someone when the API refuses; `undefined` stands for no answer at all. */
export function describeProblem(status: number | undefined): string {
  switch (status) {
    case 401:
      return 'Dit e-mailadres en wachtwoord horen niet bij elkaar.';
    case 409:
      return 'Dit e-mailadres heeft al een account. Log in met je wachtwoord.';
    case 429:
      return 'Dat waren veel pogingen na elkaar. Wacht een kwartier en probeer opnieuw.';
    default:
      return 'We raken even niet bij het postkantoor. Probeer het straks opnieuw.';
  }
}

export const roleDescriptions: Record<TenantRole, string> = {
  owner: 'Jij beheert de krant',
  admin: 'Jij helpt beheren',
  editor: 'Jij stelt de krant mee samen',
  member: 'Jij schrijft mee',
  viewer: 'Jij leest mee',
  care_staff: 'Zorgteam',
};
