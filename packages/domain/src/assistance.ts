/** Translation and layout suggestions: derived content, never the words of the family itself. */
export const ASSISTANCE_QUEUE = 'assistance';
export const TRANSLATE = 'translate';
export const SUGGEST_LAYOUT = 'suggest-layout';
/** The id of a translation or a layout run. */
export interface AssistanceJob {
  id: string;
}

export const translationFailures = ['unavailable', 'disabled', 'budget', 'gone'] as const;
export type TranslationFailure = (typeof translationFailures)[number];

export const layoutTemplates = ['photo_first', 'text_first', 'even'] as const;
export type LayoutTemplate = (typeof layoutTemplates)[number];

export interface LayoutPhoto {
  id: string;
  width: number;
  height: number;
}

export interface LayoutMessage {
  id: string;
  /** In the language of the gazette, or null when there is no approved text in that language. */
  text: string | null;
  photos: LayoutPhoto[];
}

export type LayoutProposal =
  | { kind: 'template'; template: LayoutTemplate }
  /** Ids of messages that share a page. */
  | { kind: 'grouping'; pages: string[][] }
  /** The point that stays in view when the photo is cut, from 0 to 1. */
  | { kind: 'crop'; messageId: string; mediaId: string; focusX: number; focusY: number }
  | { kind: 'headline'; messageId: string; text: string };

export const headlineMaxLength = 80;
const messagesPerPage = 4;

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();
const isLetter = (character: string | undefined) =>
  character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** Whether these are whole words in a row from the text. A headline that quotes invents nothing. */
export function isQuote(headline: string, text: string): boolean {
  const [quote, source] = [collapse(headline), collapse(text)];
  if (!/[\p{L}\p{N}]/u.test(quote)) return false;
  for (let at = source.indexOf(quote); at >= 0; at = source.indexOf(quote, at + 1)) {
    const cutsStart = isLetter(source[at - 1]) && isLetter(quote[0]);
    const cutsEnd = isLetter(source[at + quote.length]) && isLetter(quote.at(-1));
    if (!cutsStart && !cutsEnd) return true;
  }
  return false;
}

const isShare = (value: number) => value >= 0 && value <= 1;

/** What a provider answers is untrusted: everything has to fit the messages it was asked about. */
export function isValidLayout(
  proposals: readonly LayoutProposal[],
  messages: readonly LayoutMessage[],
): boolean {
  const byId = new Map(messages.map((message) => [message.id, message]));
  const single = (kind: LayoutProposal['kind']) =>
    proposals.filter((proposal) => proposal.kind === kind).length <= 1;
  const cropped = proposals.flatMap((p) => (p.kind === 'crop' ? [p.mediaId] : []));
  return (
    single('template') &&
    single('grouping') &&
    single('headline') &&
    new Set(cropped).size === cropped.length &&
    proposals.every((proposal) => {
      switch (proposal.kind) {
        case 'template':
          return layoutTemplates.includes(proposal.template);
        case 'grouping': {
          const placed = proposal.pages.flat();
          return (
            proposal.pages.every(({ length }) => length > 0 && length <= messagesPerPage) &&
            placed.length === messages.length &&
            new Set(placed).size === placed.length &&
            placed.every((id) => byId.has(id))
          );
        }
        case 'crop':
          return (
            isShare(proposal.focusX) &&
            isShare(proposal.focusY) &&
            (byId.get(proposal.messageId)?.photos ?? []).some(({ id }) => id === proposal.mediaId)
          );
        case 'headline': {
          const text = byId.get(proposal.messageId)?.text;
          return (
            text != null &&
            proposal.text.length <= headlineMaxLength &&
            isQuote(proposal.text, text)
          );
        }
      }
    })
  );
}

/** The first clause that is short enough for a headline. */
function firstClause(text: string): string | undefined {
  const [clause = ''] = collapse(text).split(/(?<=\p{L}|\p{N})[.,!?:;…](?:\s|$)/u);
  const trimmed = clause.trim();
  return trimmed.length >= 3 && trimmed.length <= 48 ? trimmed : undefined;
}

/**
 * A layout without any outside help: the same messages always give the same proposals. It is what is
 * left when providers fail, or when the family wants no software of others.
 */
export function suggestLayoutByRules(messages: readonly LayoutMessage[]): LayoutProposal[] {
  const withPhoto = messages.filter(({ photos }) => photos.length > 0);
  const proposals: LayoutProposal[] = [];

  const headlines = [...withPhoto, ...messages].flatMap(({ id, text }) => {
    const headline = text && firstClause(text);
    return headline ? [{ kind: 'headline' as const, messageId: id, text: headline }] : [];
  });
  if (headlines[0]) proposals.push(headlines[0]);

  const share = messages.length === 0 ? 0 : withPhoto.length / messages.length;
  proposals.push({
    kind: 'template',
    template: share === 0 ? 'text_first' : share >= 0.5 ? 'photo_first' : 'even',
  });

  // The opening stands alone, the others follow in pairs.
  const [opening, ...others] = messages.map(({ id }) => id);
  if (opening && others.length > 1) {
    const pages = [[opening]];
    for (let at = 0; at < others.length; at += 2) pages.push(others.slice(at, at + 2));
    proposals.push({ kind: 'grouping', pages });
  }

  // People stand in the upper half of a tall photo, and a frame on the page is wide.
  for (const { id, photos } of withPhoto) {
    const tall = photos.find(({ width, height }) => height > width * 1.2);
    if (!tall) continue;
    proposals.push({ kind: 'crop', messageId: id, mediaId: tall.id, focusX: 0.5, focusY: 0.35 });
    break;
  }
  return proposals;
}

/** 'nl-BE' and 'nl-NL' are one language; translating between them makes no sense. */
export const sameLanguage = (one: string, other: string) =>
  one.split('-')[0]?.toLowerCase() === other.split('-')[0]?.toLowerCase();
