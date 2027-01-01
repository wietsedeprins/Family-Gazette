import {
  type ChatMessage,
  type ChatReport,
  type ChatReportReason,
  type ChatRoom,
  maxUnreadCount,
} from './chat.js';

/** Dutch texts of the family chat, that the website and the app both use. */
export const chatReportReasonLabels: Record<ChatReportReason, string> = {
  hurtful: 'Het is kwetsend',
  too_personal: 'Het is te persoonlijk',
  other: 'Iets anders',
};
export const chatReportReasonOptions = Object.entries(chatReportReasonLabels).map(
  ([value, label]) => ({ value: value as ChatReportReason, label }),
);

export const chatProblems: Record<number, string> = {
  400: 'Zeg iets of kies een foto, met hoogstens 2000 tekens.',
  403: 'Dit mag je niet in deze chat.',
  404: 'Dit bericht is er niet meer.',
  409: 'Dit lukte niet, want er is intussen iets veranderd. Kijk nog eens.',
  429: 'Dat ging erg snel. Wacht een minuutje en probeer het opnieuw.',
};
export const chatEnded = 'Je hoort niet meer bij deze chat.';
export const chatOffline =
  'Er is even geen verbinding. Nieuwe berichten komen zodra die er weer is.';
export const reportThanks =
  'Bedankt om het te melden. De beheerder kijkt ernaar en weet niet dat jij het was.';
export const reportReachesNobody =
  'We hebben het bewaard, maar dit bericht komt van de enige beheerder van jullie familie. Niemand anders kan er nu iets mee doen.';

/** Why someone reads along without writing. */
export function describeSilence({ blocked, canWrite }: ChatRoom): string | undefined {
  if (canWrite) return undefined;
  return blocked
    ? 'Een beheerder heeft ervoor gezorgd dat je nu even niet kunt schrijven. Meelezen kan nog wel.'
    : 'Je leest hier alleen mee.';
}

const words = ['', '', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien'];
export function describeReaders(members: number): string {
  if (members <= 1) return 'Je bent hier nog alleen.';
  return `Alleen jullie ${words[members] ?? members} lezen mee.`;
}

export function describeUnread(count: number): string {
  if (count === 1) return '1 nieuw bericht';
  return `${count >= maxUnreadCount ? `${maxUnreadCount - 1}+` : count} nieuwe berichten`;
}

const timeZone = 'Europe/Brussels';
const time = new Intl.DateTimeFormat('nl-BE', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone,
});
const day = { weekday: 'long', day: 'numeric', month: 'long', timeZone } as const;
const thisYear = new Intl.DateTimeFormat('nl-BE', day);
const otherYear = new Intl.DateTimeFormat('nl-BE', { ...day, year: 'numeric' });
const date = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone,
});

export const describeChatTime = (moment: string): string =>
  time.format(new Date(moment)).replace(':', '.');

/** The same for two messages exactly when they were sent on the same day in Belgium. */
export const chatDay = (moment: string | Date): string => date.format(new Date(moment));

export function describeChatDay(moment: string, now = new Date()): string {
  const that = chatDay(moment);
  if (that === chatDay(now)) return 'Vandaag';
  if (that === chatDay(new Date(now.getTime() - 24 * 60 * 60 * 1_000))) return 'Gisteren';
  const sameYear = that.slice(0, 4) === chatDay(now).slice(0, 4);
  return (sameYear ? thisYear : otherYear).format(new Date(moment));
}

/** What is below the words of a message, after the name. */
export function describeChatMoment({
  createdAt,
  editedAt,
}: Pick<ChatMessage, 'createdAt' | 'editedAt'>): string {
  return `${describeChatTime(createdAt)}${editedAt ? ', aangepast' : ''}`;
}

/** The moment on a report, which can be weeks old. */
export function describeReport({ reason, reportedAt }: ChatReport, now = new Date()): string {
  const when = describeChatDay(reportedAt, now);
  return `${chatReportReasonLabels[reason]}. Gemeld: ${when.toLowerCase()}.`;
}
