import type {
  Edition,
  EditionDetail,
  EditionIssue,
  EditionPageArrangements,
  PageArrangement,
} from './editions.js';
import { languageName, lastMonth } from './assistance-forms.js';

/** Dutch texts of the kiosk, that the website and the app both use. */
const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('nl-BE', { ...options, timeZone: 'UTC' }).format(new Date(day));
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** The last day of a month; month 1 is January. */
const endOfMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

type Period = Pick<Edition, 'periodStart' | 'periodEnd'>;

/** 'Januari 2027' or '2026' for a whole month or year, and else the first and the last day. */
export function describePeriod({ periodStart: start, periodEnd: end }: Period): string {
  const year = start.slice(0, 4);
  if (start === `${year}-01-01` && end === `${year}-12-31`) return year;
  const month = Number(start.slice(5, 7));
  if (start.endsWith('-01') && end === endOfMonth(Number(year), month)) {
    return capitalise(format(start, { month: 'long', year: 'numeric' }));
  }
  const options = { day: 'numeric', month: 'long' } as const;
  const from = format(start, end.startsWith(year) ? options : { ...options, year: 'numeric' });
  return `${from} tot ${format(end, { ...options, year: 'numeric' })}`;
}

/** What it is called at the kiosk: its days, and that it is a yearbook. */
export const editionName = (edition: Period & Pick<Edition, 'publicationType'>): string =>
  edition.publicationType === 'yearbook'
    ? `Jaarboek ${describePeriod(edition)}`
    : describePeriod(edition);

/** `you` waits for a person, `busy` for the machine, `done` is approved and `wrong` is not. */
export type EditionTone = 'you' | 'busy' | 'done' | 'wrong';

const states: Record<Edition['status'], readonly [EditionTone, string]> = {
  draft: ['you', 'Nog niet opgemaakt'],
  composing: ['busy', 'Wordt opgemaakt'],
  review: ['you', 'Lees de proef na'],
  approved: ['busy', 'Goedgekeurd, we maken het bestand voor de drukker'],
  rendered: ['done', 'Goedgekeurd'],
  queued_for_print: ['done', 'Klaar voor de drukker'],
  printing: ['done', 'Wordt gedrukt'],
  shipped: ['done', 'Onderweg'],
  delivered: ['done', 'Bezorgd'],
  failed: ['wrong', 'Niet gelukt'],
  cancelled: ['wrong', 'Weggelegd'],
};

export function describeEdition({ status }: Pick<Edition, 'status'>): {
  tone: EditionTone;
  label: string;
} {
  const [tone, label] = states[status];
  return { tone, label };
}

export const isWaiting = ({ status }: Pick<Edition, 'status'>): boolean =>
  status === 'composing' || status === 'approved';

/** Whether the finished pages are there for the whole family. */
export const isPublished = ({ status }: Pick<Edition, 'status'>): boolean =>
  states[status][0] === 'done';

/** The edition to open first: one that waits for a person, and else the newest. */
export const firstToOpen = <T extends Pick<Edition, 'status'>>(editions: readonly T[]) =>
  editions.find((edition) => describeEdition(edition).tone === 'you') ?? editions[0];

const issueTexts: Record<EditionIssue['code'], (page: number) => string> = {
  photo_missing: (page) => `Op bladzijde ${page} ontbreekt een foto.`,
  photo_low_resolution: (page) => `Een foto op bladzijde ${page} is te klein om scherp te drukken.`,
  text_outside_safe_area: (page) => `Op bladzijde ${page} komt de tekst te dicht bij de snijrand.`,
  text_overflow: (page) => `Op bladzijde ${page} past een tekst niet op haar plaats.`,
  not_translated: (page) => `Een bericht op bladzijde ${page} is niet vertaald.`,
  unsupported_characters: (page) =>
    `Op bladzijde ${page} staat een teken dat we niet kunnen drukken.`,
};

export interface EditionCheck {
  good: boolean;
  text: string;
  /** The message to change. */
  messageId: string | null;
}

/** More than this is counted instead of listed. */
const maxIssues = 6;

/** What a person should know before saying yes: what is in order and what is not. */
export function checkEdition(
  edition: Pick<EditionDetail, 'issues' | 'outdated' | 'newMessageCount' | 'pageCount' | 'locale'>,
): EditionCheck[] {
  const { issues, outdated, newMessageCount, pageCount, locale } = edition;
  const has = (...codes: EditionIssue['code'][]) => issues.some(({ code }) => codes.includes(code));
  const note = (good: boolean, text: string) => ({ good, text, messageId: null });
  const found = new Map(
    issues.map(({ code, page, messageId }) => [
      `${code} ${page} ${messageId}`,
      { good: false, text: issueTexts[code](page), messageId },
    ]),
  );
  const listed = [...found.values()];
  const more = listed.length - maxIssues;
  return [
    ...(outdated
      ? [note(false, 'Een bericht veranderde nadat dit werd opgemaakt. Maak het opnieuw op.')]
      : []),
    ...(newMessageCount > 0
      ? [
          note(
            false,
            newMessageCount === 1
              ? 'Er kwam een bericht bij. Maak het opnieuw op om het mee te nemen.'
              : `Er kwamen ${newMessageCount} berichten bij. Maak het opnieuw op om ze mee te nemen.`,
          ),
        ]
      : []),
    ...(pageCount && !has('text_outside_safe_area', 'text_overflow')
      ? [
          note(
            true,
            `${pageCount === 1 ? '1 bladzijde' : `${pageCount} bladzijden`}, alles blijft binnen de snijrand.`,
          ),
        ]
      : []),
    ...(pageCount && !has('not_translated')
      ? [note(true, `Elk bericht staat in het ${languageName(locale)}.`)]
      : []),
    ...listed.slice(0, maxIssues),
    ...(more > 0 ? [note(false, `En nog ${more} andere.`)] : []),
  ];
}

/** Whether the yes may be given now; the server checks it again. */
export const mayApprove = ({
  canApprove,
  outdated,
  issues,
}: Pick<EditionDetail, 'canApprove' | 'outdated' | 'issues'>): boolean =>
  canApprove && !outdated && issues.every(({ severity }) => severity !== 'error');

export const editionFailureText = ({
  failure,
  approvedAt,
}: Pick<Edition, 'failure' | 'approvedAt'>): string =>
  approvedAt
    ? 'Het bestand voor de drukker lukte niet. Aan de goedgekeurde bladzijden is niets veranderd.'
    : failure === 'invalid'
      ? 'De bladzijden kwamen niet door onze controle. Maak ze opnieuw op.'
      : 'Het opmaken lukte niet. Aan jullie berichten is niets veranderd. Probeer het opnieuw.';

export const createEditionProblems: Record<number, string> = {
  400: 'Kies een begin en een einde, hoogstens een jaar uit elkaar.',
  403: 'Alleen wie de krant samenstelt, kan dit.',
  409: 'Voor deze dagen ligt er al een in de kiosk.',
};
export const composeEditionProblems: Record<number, string> = {
  400: 'De titel telt hoogstens 60 tekens.',
  403: 'Alleen wie de krant samenstelt, kan dit.',
  409: 'In deze periode hangt er niets aan de lijn, of meer dan er in past.',
};
export const editionProblems: Record<number, string> = {
  403: 'Alleen wie de krant samenstelt, kan dit.',
  409: 'Dit lukte niet, want er is intussen iets veranderd. Kijk nog eens.',
};

export const arrangementNames: Record<PageArrangement, string> = {
  wall: 'Muur vol',
  mixed: 'Groot en klein',
  down: 'Van boven naar onder',
  large: 'Groot beeld',
  reading: 'Leesblad',
};

const numbers = ['drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien'];
/** What is true of every arrangement. Nothing on a page with only words. */
export function wholePhotosText(count: number): string | undefined {
  if (count === 0) return undefined;
  if (count === 1) return 'De foto staat er volledig op.';
  if (count === 2) return 'Beide foto’s staan er volledig op.';
  return `Alle ${numbers[count - 3] ?? count} de foto’s staan er volledig op.`;
}

export const arrangementText = ({
  arrangement,
  automatic,
  options,
}: Pick<EditionPageArrangements, 'arrangement' | 'automatic' | 'options'>): string =>
  options.length === 1
    ? 'Wat op deze bladzijde hangt, past alleen zo.'
    : arrangement === automatic
      ? 'De krant koos zelf deze indeling. Past een andere beter bij jullie?'
      : 'Deze indeling koos iemand van jullie. Je kan nog altijd wisselen.';

export const arrangePageProblems: Record<number, string> = {
  403: 'Alleen wie de krant samenstelt, kan dit.',
  409: 'De krant is intussen veranderd. Open de bladzijde opnieuw vanuit de kiosk.',
  429: 'Je wisselde net heel vaak. Probeer het straks opnieuw.',
};

const DAY = 24 * 60 * 60 * 1_000;

/**
 * What to propose: the month that is almost over or just was, or the year. Never one from before
 * the family `began`, because nothing can hang there.
 */
export function suggestPeriod(
  type: Edition['publicationType'],
  began: string,
  now = new Date(),
): { periodStart: string; periodEnd: string } {
  // In the first half of a month people make the gazette of the month before it.
  const back = (type === 'yearbook' ? 182 : 15) * DAY;
  const wanted = new Date(
    Math.max(now.getTime() - back, Math.min(Date.parse(began), now.getTime())),
  );
  const [year = '', month = ''] = lastMonth(wanted).periodEnd.split('-');
  return type === 'yearbook'
    ? { periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` }
    : {
        periodStart: `${year}-${month}-01`,
        periodEnd: endOfMonth(Number(year), Number(month)),
      };
}

/** Months or years to pick from on a phone, the newest first. Always holds the suggested one. */
export function periodChoices(
  type: Edition['publicationType'],
  began: string,
  now = new Date(),
): { periodStart: string; periodEnd: string }[] {
  const [year, month] = lastMonth(now).periodEnd.split('-').map(Number) as [number, number];
  const first = lastMonth(new Date(began)).periodEnd;
  const choices =
    type === 'yearbook'
      ? [0, 1, 2].map((back) => ({
          periodStart: `${year - back}-01-01`,
          periodEnd: `${year - back}-12-31`,
        }))
      : [0, 1, 2, 3].map((back) => {
          const start = new Date(Date.UTC(year, month - 1 - back, 1));
          return {
            periodStart: start.toISOString().slice(0, 10),
            periodEnd: endOfMonth(start.getUTCFullYear(), start.getUTCMonth() + 1),
          };
        });
  return choices.filter(({ periodEnd }, at) => at === 0 || periodEnd >= first);
}
