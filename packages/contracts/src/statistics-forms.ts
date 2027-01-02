import { formatMoney } from './billing-forms.js';
import type { Statistics, StatisticPage, VisitSource } from './statistics.js';

/** What the website counts, and the Dutch texts of the page that shows it. */
const ofFamily: Record<string, StatisticPage> = {
  berichten: 'messages',
  verjaardagen: 'birthdays',
  'over-de-straat': 'chat',
  vertalen: 'translations',
  kiosk: 'kiosk',
  krant: 'gazette',
};
const first: Record<string, StatisticPage> = {
  '': 'start',
  'account-maken': 'sign-up',
  inloggen: 'sign-in',
  wachtwoord: 'password',
  bevestigen: 'password',
  uitnodiging: 'invitation',
  cadeau: 'present',
  cadeaus: 'present',
  abonnementen: 'plans',
  organisaties: 'organization',
  gegevens: 'own-data',
};
/** The people of the company itself, who would count as visitors. */
const ownRooms = new Set(['beheer', 'drukkerij', 'proefbetaling']);

/** Turns an address into the kind of page, so the address stays in the browser. */
export function pageOfPath(path: string): StatisticPage | undefined {
  const [part = '', id, room] = path.split('/').slice(1);
  if (ownRooms.has(part)) return undefined;
  if (part !== 'families') return first[part] ?? 'other';
  if (!id || id === 'nieuw') return 'families';
  return room ? (ofFamily[room] ?? 'family') : 'family';
}

const searchers = /(^|\.)(google|bing|duckduckgo|ecosia|qwant|yahoo|startpage|brave)\./;
const socials =
  /(^|\.)(facebook|instagram|whatsapp|linkedin|pinterest|tiktok|youtube|reddit|t|x|twitter|bsky|threads)\.(com|net|co|app)$/;

/** How somebody came in, or nothing when it was from another page of ours. */
export function sourceOf(path: string, referrer: string, ownHost: string): VisitSource | undefined {
  if (pageOfPath(path) === 'invitation') return 'invitation';
  if (!referrer) return 'direct';
  let host: string;
  try {
    host = new URL(referrer).hostname;
  } catch {
    return 'direct';
  }
  if (host === ownHost) return undefined;
  if (searchers.test(host)) return 'search';
  return socials.test(host) ? 'social' : 'other';
}

export const statisticPageNames: Record<StatisticPage, string> = {
  start: 'Voorpagina',
  'sign-up': 'Account maken',
  'sign-in': 'Inloggen',
  password: 'Wachtwoord en e-mail',
  invitation: 'Uitnodiging',
  present: 'Cadeau',
  plans: 'Prijzen',
  families: 'Brievenbussen',
  family: 'De straat',
  messages: 'Waslijn',
  birthdays: 'Verjaardagen',
  chat: 'Over de straat',
  translations: 'Vertalen',
  kiosk: 'Kiosk',
  gazette: 'Krant klaarmaken',
  organization: 'Woonzorgcentrum',
  'own-data': 'Jouw gegevens',
  other: 'Andere',
};
const sourceNames: Record<VisitSource, string> = {
  invitation: 'Via een uitnodiging',
  search: 'Via een zoekmachine',
  social: 'Via sociale media',
  other: 'Via een andere website',
  direct: 'Rechtstreeks',
};

export const statisticPeriods = [
  { weeks: 4, label: '4 weken' },
  { weeks: 12, label: '12 weken' },
  { weeks: 52, label: 'Een jaar' },
] as const;

const whole = new Intl.NumberFormat('nl-BE', { useGrouping: 'always' });
export const countLabel = (value: number) => whole.format(value);
const day = (date: string) =>
  new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  );
const seconds = (ms: number) =>
  `${new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(ms / 1_000)} s`;
export const dayMonth = day;

export interface StatisticBar {
  label: string;
  value: number;
  /** From 0 to 1, of the largest one. */
  share: number;
}
function bars(items: [label: string, value: number][]): StatisticBar[] {
  const most = Math.max(1, ...items.map(([, value]) => value));
  return items.map(([label, value]) => ({ label, value, share: value / most }));
}

export const weekBars = ({ weeks }: Pick<Statistics, 'weeks'>): StatisticBar[] =>
  bars(weeks.map(({ from, visitors }) => [`Week van ${day(from)}`, visitors]));

/** Two halves that count other people: the second one also has who said no to the cookie. */
export function describeJourney({ visits, accounts }: Pick<Statistics, 'visits' | 'accounts'>) {
  return [
    {
      title: 'Bezoekers met een koekje',
      steps: bars([
        ['Kwamen langs', visits.visitors],
        ['Bekeken het inschrijven', visits.sawSignUp],
        ['Maakten een account', visits.madeAccount],
      ]),
    },
    {
      title: 'Alle nieuwe accounts',
      steps: bars([
        ['Gemaakt', accounts.made],
        ['Zitten in een familie', accounts.inFamily],
        ['Schreven een bericht', accounts.wroteMessage],
        ['Kregen een krant', accounts.gotGazette],
      ]),
    },
  ];
}

export const describeSources = ({ sources }: Pick<Statistics, 'sources'>): StatisticBar[] =>
  bars(
    (Object.keys(sourceNames) as VisitSource[])
      .map((source): [string, number] => [sourceNames[source], sources[source]])
      .sort(([, a], [, b]) => b - a),
  );

export interface StatisticTag {
  label: string;
  value: string;
  before: string;
  /** Something to look at. */
  wrong: boolean;
}

/** The price tags in the counter: what families did, and what came in. */
export function describeTotals(statistics: Statistics): StatisticTag[] {
  const { totals, previous, currency } = statistics;
  const tag = (label: string, key: Exclude<keyof typeof totals, 'receivedMinor'>) => ({
    label,
    value: countLabel(totals[key]),
    before: countLabel(previous[key]),
    wrong: key === 'failedPayments' && totals[key] > 0,
  });
  const money = (minor: number) => formatMoney(minor, currency);
  return [
    tag('actieve families', 'activeFamilies'),
    tag('berichten', 'messages'),
    tag('foto’s', 'photos'),
    tag('kranten goedgekeurd', 'gazettes'),
    {
      label: 'ontvangen',
      value: money(totals.receivedMinor),
      before: money(previous.receivedMinor),
      wrong: false,
    },
    tag('nieuwe abonnementen', 'newSubscriptions'),
    tag('opzeggingen', 'cancellations'),
    tag('cadeaus', 'gifts'),
    tag('mislukte betalingen', 'failedPayments'),
  ];
}

export interface StatisticPageRow {
  name: string;
  views: string;
  speed: string;
  slow: boolean;
  errors: string;
  broken: boolean;
}
/** Google calls a page slow when its largest part takes longer than this. */
const SLOW_MS = 2_500;
export const describePages = ({ pages }: Pick<Statistics, 'pages'>): StatisticPageRow[] =>
  [...pages]
    .sort((a, b) => b.views - a.views)
    .map(({ page, views, loadMs, errors }) => ({
      name: statisticPageNames[page],
      views: countLabel(views),
      speed: loadMs === null ? 'niet gemeten' : seconds(loadMs),
      slow: loadMs !== null && loadMs > SLOW_MS,
      errors: countLabel(errors),
      broken: errors > 0,
    }));

/** How much the numbers of visitors leave out. */
export function describeAnswers({ consent: { yes, no } }: Pick<Statistics, 'consent'>): string {
  const all = yes + no;
  if (all === 0) return 'Nog niemand antwoordde op de vraag over het koekje.';
  return `Van de ${countLabel(all)} mensen die antwoordden, zei ${Math.round((yes / all) * 100)}% ja. Wie nee zei, staat niet in de bezoekcijfers.`;
}

/** 'December 2026' */
export const reportMonth = (month: string): string => {
  const text = new Intl.DateTimeFormat('nl-BE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01`));
  return text.charAt(0).toUpperCase() + text.slice(1);
};
/** '2026-12' one month before '2027-01'. */
export function monthBefore(month: string, count = 1): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 - count, 1)).toISOString().slice(0, 7);
}

/** The question about the cookie, and what the page behind it tells. */
export const cookieQuestion = {
  title: 'Lust je een koekje?',
  text: 'Met één koekje zien we welke pagina’s goed werken en waar het stroef loopt. In je berichten en foto’s kijken we nooit. Zeg je nee, dan werkt alles net zo goed.',
  yes: 'Ja, tel mij mee',
  no: 'Nee, tel mij niet mee',
  more: 'Lees wat we tellen',
} as const;
