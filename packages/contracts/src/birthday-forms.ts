import type { z } from 'zod';
import { type Birthday, createBirthdayRequestSchema, type FamilyClosing } from './birthdays.js';
import type { FamilyRole } from './families.js';
import { checkForm, type FieldErrors, type FormCheck } from './forms.js';

/** Dutch texts of the birthday calendar, that the website and the app both use. */
const DAY_MS = 86_400_000;
const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('nl-BE', { ...options, timeZone: 'UTC' }).format(new Date(day));
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const monthOptions = Array.from({ length: 12 }, (_, at) => ({
  value: String(at + 1),
  label: capitalise(format(`2000-${String(at + 1).padStart(2, '0')}-01`, { month: 'long' })),
}));

/** 'vandaag', 'morgen', 'over 9 dagen', and nothing when it is more than a month away. */
export function describeDaysUntil(days: number): string | undefined {
  if (days <= 0) return 'vandaag';
  if (days === 1) return 'morgen';
  return days <= 31 ? `over ${days} dagen` : undefined;
}

export interface BirthdayLine {
  /** 'Noor wordt 6' */
  title: string;
  /** 'Maandag 11 januari, over 9 dagen' */
  when: string;
  age: number | null;
}

/** `today` is a day such as '2027-01-02' where the person who looks is. */
export function describeBirthday({ name, next }: Birthday, today: string): BirthdayLine {
  const days = Math.round((Date.parse(next.date) - Date.parse(today)) / DAY_MS);
  const until = describeDaysUntil(days);
  const date = capitalise(format(next.date, { weekday: 'long', day: 'numeric', month: 'long' }));
  return {
    title: next.age === null ? `${name} is jarig` : `${name} wordt ${next.age}`,
    when: until ? `${date}, ${until}` : date,
    age: next.age,
  };
}

/** The day on the clock of whoever looks, so 'vandaag' is right just after midnight. */
export function dayOf(moment: Date, timeZone = 'Europe/Brussels'): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(moment);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

const numberIn = (text: string | undefined) =>
  text !== undefined && /^\d+$/.test(text.trim()) ? Number(text) : undefined;

const birthdayMessages: FieldErrors = {
  name: 'Vul een naam in, hoogstens 80 tekens.',
  day: 'Deze dag bestaat niet in die maand.',
  month: 'Kies een maand.',
  year: 'Vul een jaar in zoals 1939, of laat het leeg.',
};

/** A form has texts; the API has numbers, and no year when nobody tells it. */
export function checkBirthdayForm(
  values: Record<string, string>,
): FormCheck<z.infer<typeof createBirthdayRequestSchema>> {
  return checkForm(
    createBirthdayRequestSchema,
    {
      name: values.name,
      day: numberIn(values.day),
      month: numberIn(values.month),
      year: values.year?.trim() ? (numberIn(values.year) ?? Number.NaN) : null,
    },
    birthdayMessages,
  );
}

/** What a form starts with for a birthday that is there. */
export const birthdayValues = ({ name, day, month, year }: Birthday): Record<string, string> => ({
  name,
  day: String(day),
  month: String(month),
  year: year === null ? '' : String(year),
});

export const mayKeepBirthdays = (role: FamilyRole) => role !== 'reader';
export const birthdayProblems = {
  403: 'Je leest alleen mee, dus verjaardagen bijhouden kan niet.',
  404: 'Deze verjaardag staat er niet meer.',
} as const;
export const fullCalendar = 'De kalender is vol. Haal eerst een verjaardag weg.';
export const noBirthdays =
  'De kalender is nog leeg. Zet er een verjaardag in, dan komt er vanzelf taart in de krant.';
export const birthdaysText =
  'Wie hier staat, krijgt een taart op de laatste bladzijde van de krant.';
export const birthdayYearHint = 'Geboortejaar, als je het wilt zeggen';

/** The card above the birthdays, or nothing when the family has no closing day. */
export function describeClosing(
  { closing }: Pick<FamilyClosing, 'closing'>,
  familyName: string,
): { title: string; text: string } | undefined {
  if (!closing) return undefined;
  const { daysLeft, closesOn, messages } = closing;
  const until =
    describeDaysUntil(daysLeft) ?? `op ${format(closesOn, { day: 'numeric', month: 'long' })}`;
  const hang =
    messages === 0
      ? 'Er hangt nog niets aan de waslijn.'
      : messages === 1
        ? 'Er hangt 1 bericht aan de waslijn.'
        : `Er hangen ${messages} berichten aan de waslijn.`;
  return { title: `De krant van ${familyName} sluit ${until}`, text: `${hang} Is er nog nieuws?` };
}
export const closingMailText =
  'Mail me een paar dagen voor de krant sluit, als ik nog niets schreef.';
export const closingMailUnconfirmed = 'Je krijgt de mail pas als je je e-mailadres bevestigd hebt.';

/** The days of a month to close on. The 31st is the last day, whatever the month. */
export const closingDayOptions = [
  { value: '31', label: 'De laatste dag van de maand' },
  ...Array.from({ length: 30 }, (_, at) => ({ value: String(at + 1), label: `Dag ${at + 1}` })),
  { value: '', label: 'Geen vaste dag, en geen herinneringen' },
];
export const closingDayFrom = (value: string | undefined): number | null => numberIn(value) ?? null;
