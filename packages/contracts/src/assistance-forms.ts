import type { LayoutProposal, LayoutRun, TranslatedMessage, Translation } from './assistance.js';
import type { Message } from './content.js';
import { localeLabels } from './forms.js';

/** Dutch texts of the street signs, that the website and the app both use. */
export const languageName = (locale: string): string => localeLabels[locale] ?? locale;

/**
 * `blue` is screwed on, `yellow` waits for a person, `blank` has to be asked for, `red` went wrong.
 * `own` needs no sign: the message is in that language already, or has no words.
 */
export type SignTone = 'blue' | 'yellow' | 'blank' | 'red' | 'own';
export interface Sign {
  tone: SignTone;
  label: string;
}

const language = (locale: string) => locale.split('-')[0];

export function describeSign({ message, translation }: TranslatedMessage, locale: string): Sign {
  if (!message.body) return { tone: 'own', label: 'Alleen foto’s' };
  if (language(message.sourceLocale) === language(locale)) {
    return { tone: 'own', label: `Staat al in het ${languageName(locale)}` };
  }
  if (!translation) return { tone: 'blank', label: 'Nog niet vertaald' };
  if (translation.status === 'queued') return { tone: 'blank', label: 'Wordt vertaald' };
  if (translation.status === 'failed') return { tone: 'red', label: 'Niet gelukt' };
  if (translation.outdated) return { tone: 'yellow', label: 'Het bericht veranderde' };
  return translation.reviewStatus === 'approved'
    ? { tone: 'blue', label: 'Goedgekeurd' }
    : { tone: 'yellow', label: 'Lees na' };
}

/** The message to open first: one that waits for a person, or else one that went wrong. */
export function firstToReview(
  rows: readonly TranslatedMessage[],
  locale: string,
): TranslatedMessage | undefined {
  const withTone = (...tones: SignTone[]) =>
    rows.find((row) => tones.includes(describeSign(row, locale).tone));
  return withTone('yellow') ?? withTone('red', 'blank') ?? withTone('blue');
}

/** What is not there yet and can be asked for all at once. */
export const toTranslate = (rows: readonly TranslatedMessage[], locale: string): string[] =>
  rows
    .filter(
      (row) =>
        row.message.canTranslate &&
        row.translation?.status !== 'queued' &&
        ['blank', 'red'].includes(describeSign(row, locale).tone),
    )
    .map(({ message }) => message.id);

export const describeSource = ({ sourceLocale, authorName }: Message): string =>
  `${languageName(sourceLocale)}, zo schreef ${authorName} het`;

/** Who made the words on a sign. */
export function describeMaker({ locale, reviewStatus, reviewerName }: Translation): string {
  const by = reviewerName ? ` door ${reviewerName}` : '';
  if (reviewStatus === 'approved') return `${languageName(locale)}, goedgekeurd${by}`;
  if (reviewStatus === 'reviewed') return `${languageName(locale)}, nagelezen${by}`;
  return `${languageName(locale)}, vertaald door software`;
}

export const translationFailures: Record<NonNullable<Translation['failure']>, string> = {
  unavailable: 'De vertaling lukte niet. Aan het bericht is niets veranderd. Probeer het opnieuw.',
  disabled: 'Hulp van buitenaf staat uit, dus dit bericht werd niet vertaald.',
  budget: 'Deze maand is er al veel vertaald. Volgende maand kan het weer.',
  gone: 'Dit bericht hing even niet aan de lijn. Hangt het er weer, probeer het dan opnieuw.',
};

export const translationProblems: Record<number, string> = {
  400: 'De vertaling kan niet leeg zijn, en hoogstens 10.000 tekens lang.',
  403: 'Dit mag je niet bij dit bericht.',
  409: 'Dit lukte niet, want er is intussen iets veranderd. Kijk nog eens.',
};
export const layoutProblems: Record<number, string> = {
  400: 'Kies een begin en een einde, hoogstens een jaar uit elkaar.',
  403: 'Alleen wie de krant samenstelt, kan dit.',
  409: 'In deze periode hangt er niets aan de lijn, of meer dan 200 berichten.',
};
export const decisionProblems: Record<number, string> = {
  403: 'Alleen wie de krant samenstelt, kan dit.',
  409: 'De berichten of de vertaling zijn intussen veranderd. Vraag nieuwe voorstellen.',
};

export const outsideHelp =
  'Vertalen en opmaakhulp kan met software van buitenaf. Jullie foto’s en berichten trainen niets.';
export const outsideHelpOff =
  'Hulp van buitenaf staat uit. Er vertrekt niets, dus er komen geen nieuwe vertalingen. Voorstellen voor de opmaak maken we met vaste regels.';

const count = (amount: number, one: string, more: string) =>
  `${amount} ${amount === 1 ? one : more}`;

const templates = {
  photo_first: ['De foto’s voorop', 'Een grote foto boven aan het blad.'],
  text_first: ['De woorden voorop', 'Grote letters, want er zijn weinig foto’s.'],
  even: ['Foto’s en woorden naast elkaar', 'Van allebei is er ongeveer evenveel.'],
} as const;

export interface ProposalText {
  kind: string;
  title: string;
  detail: string;
  /** The title quotes a message, in the language of the gazette. */
  quote: boolean;
}

/** `authorOf` finds who wrote a message, when that message is still there. */
export function describeProposal(
  proposal: LayoutProposal,
  authorOf: (messageId: string) => string | undefined,
): ProposalText {
  switch (proposal.kind) {
    case 'headline': {
      const author = authorOf(proposal.messageId);
      return {
        kind: 'Kop',
        title: proposal.text,
        detail: author
          ? `Letterlijk uit het bericht van ${author}, of uit de goedgekeurde vertaling.`
          : 'Letterlijk uit een bericht.',
        quote: true,
      };
    }
    case 'template': {
      const [title, detail] = templates[proposal.template];
      return { kind: 'Bladschikking', title, detail, quote: false };
    }
    case 'grouping': {
      const sizes = proposal.pages.map(({ length }) => length);
      const shown = sizes.slice(0, 4).join(', ');
      return {
        kind: 'Verdeling',
        title: `Alles op ${count(sizes.length, 'bladzijde', 'bladzijden')}`,
        detail: `Berichten per bladzijde: ${shown}${sizes.length > 4 ? ' enzovoort' : ''}.`,
        quote: false,
      };
    }
    case 'crop': {
      const author = authorOf(proposal.messageId);
      const { focusY } = proposal;
      const part = focusY < 0.4 ? 'De bovenkant' : focusY > 0.6 ? 'De onderkant' : 'Het midden';
      return {
        kind: 'Uitsnede',
        title: `${part} blijft in beeld`,
        detail: author
          ? `De foto van ${author} past niet helemaal op het blad.`
          : 'Een foto past niet helemaal op het blad.',
        quote: false,
      };
    }
  }
}

/** The first page with every suggestion that nobody turned down. */
export function previewPage(run: Pick<LayoutRun, 'messageIds' | 'suggestions'>) {
  const open = run.suggestions
    .filter(({ status }) => status !== 'rejected')
    .map(({ proposal }) => proposal);
  const find = <K extends LayoutProposal['kind']>(kind: K) =>
    open.find((proposal): proposal is Extract<LayoutProposal, { kind: K }> => {
      return proposal.kind === kind;
    });
  return {
    template: find('template')?.template ?? ('even' as const),
    headline: find('headline')?.text,
    crops: open.filter((proposal) => proposal.kind === 'crop'),
    messageIds: (find('grouping')?.pages[0] ?? run.messageIds).slice(0, 3),
  };
}

const brusselsDay = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Europe/Brussels',
});
/** The last month up to today, as a form fills it in. */
export function lastMonth(now = new Date()): { periodStart: string; periodEnd: string } {
  const before = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1_000);
  return { periodStart: brusselsDay.format(before), periodEnd: brusselsDay.format(now) };
}
