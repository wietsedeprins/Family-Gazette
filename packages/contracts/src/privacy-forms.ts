import { timeSpan } from './admin-forms.js';
import { fullDay } from './billing-forms.js';
import type { DataOverview, DataRequest, SupportVisit } from './privacy.js';

/** Dutch texts about somebody's own data. For the website and the app. */

/** 'Nora van Family Gazette', when it was and the reason, for who looked along. */
export const describeVisit = (visit: SupportVisit) => ({
  who: `${visit.operatorName} van Family Gazette`,
  when: timeSpan(visit),
  reason: visit.reason,
});
export const nobodyLooked = 'Niemand van Family Gazette keek bij jullie binnen.';

const size = (bytes: number) =>
  bytes < 1_000_000
    ? 'minder dan 1 MB'
    : `${new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 0 }).format(bytes / 1_000_000)} MB`;

const usual = 'Je berichten, foto’s en kranten in één bestand. Klaar binnen het uur.';
/** What can be done now about a copy of everything. */
export function describeExport(request: DataRequest | null): {
  text: string;
  /** Somebody is packing, so the page looks again. */
  busy: boolean;
  /** The id of a file that can be fetched. */
  file?: string;
} {
  if (request?.status === 'queued') {
    return { text: 'We pakken alles in. Je krijgt een mail zodra het klaarstaat.', busy: true };
  }
  if (request?.status === 'ready' && request.expiresAt) {
    const until = `Het ligt klaar tot ${fullDay(request.expiresAt)}`;
    const weight = request.sizeBytes === null ? '' : `, ${size(request.sizeBytes)}`;
    return { text: `${until}${weight}.`, busy: false, file: request.id };
  }
  if (request?.status === 'failed') {
    return { text: 'Het inpakken lukte niet. Vraag het nog eens.', busy: false };
  }
  if (request?.status === 'expired') {
    return { text: `Je vorige bestand is opgeruimd. ${usual}`, busy: false };
  }
  return { text: usual, busy: false };
}

/** What has to happen before an account can go. */
const blockerTexts: Record<DataOverview['blockers'][number]['reason'], (name: string) => string> = {
  company: () => 'Je beheert Family Gazette zelf. Geef dat eerst aan iemand anders.',
  organization: (name) => `Jij bent de enige eigenaar van ${name}. Geef dat eerst door.`,
  account: (name) => `Jij bent de enige eigenaar van het account ${name}. Geef dat eerst door.`,
  family: (name) => `Jij bent de enige beheerder van ${name}. Maak eerst iemand anders beheerder.`,
};
export const describeBlocker = ({ reason, name }: DataOverview['blockers'][number]): string =>
  blockerTexts[reason](name);

/** What goes, what stays and when. Said before anybody types a password. */
export function describeDeletion({ goesAlong, deletionDays }: DataOverview): string[] {
  const names = new Intl.ListFormat('nl', { type: 'conjunction' }).format(goesAlong);
  return [
    `Over ${deletionDays} dagen verdwijnt je account. Tot dan kun je je bedenken.`,
    ...(goesAlong.length > 0
      ? [`Daar zit niemand anders in, dus dit gaat mee: ${names}, met alle berichten en kranten.`]
      : []),
    'Wat je schreef, je foto’s en je chat worden gewist.',
    'Kranten die al verschenen zijn bij een familie die blijft, houdt die familie.',
    'Wil je iets bewaren? Haal dan eerst je gegevens op.',
  ];
}
export const scheduledText = ({ scheduledFor }: Pick<DataRequest, 'scheduledFor'>): string =>
  scheduledFor
    ? `Je account verdwijnt op ${fullDay(scheduledFor)}. Tot dan verandert er niets.`
    : 'Je account wordt verwijderd.';

export const exportProblems: Record<number, string> = {
  429: 'Dat waren veel aanvragen na elkaar. Probeer het morgen opnieuw.',
};
export const deletionProblems: Record<number, string> = {
  400: 'Vul je wachtwoord in.',
  403: 'Dit wachtwoord klopt niet.',
  409: 'Dit kan nu niet, want anderen blijven dan achter zonder beheerder. Kijk nog eens.',
};
export const deletionErrors = { password: 'Vul je wachtwoord in.' };
