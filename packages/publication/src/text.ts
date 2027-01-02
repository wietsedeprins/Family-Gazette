import { fontMetrics } from './font-metrics.js';

export type Face = keyof typeof fontMetrics;

const MM_PER_POINT = 25.4 / 72;
export const points = (size: number) => size * MM_PER_POINT;

const tableOf = (face: Face): ReadonlyMap<number, number> =>
  new Map(
    fontMetrics[face].flatMap(([start, widths]) => widths.map((width, at) => [start + at, width])),
  );
const tables = { display: tableOf('display'), body: tableOf('body'), strong: tableOf('strong') };

const EMOJI_WIDTH = 1_270;
const isPicture = (character: string) =>
  /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(character);
/** Joins or colours the character before it, and takes no room of its own. */
const isInvisible = (character: string) =>
  /\u200D|\uFE0F|\p{Emoji_Modifier}|\p{M}/u.test(character);

function widthOf(character: string, face: Face): number | undefined {
  const code = character.codePointAt(0) ?? 0;
  // The heavy body font steps in for a letter that the display font lacks.
  return tables[face].get(code) ?? tables.strong.get(code);
}

/** Whether another font has to draw this letter, because the display font lacks it. */
export const isBorrowed = (character: string, face: Face): boolean =>
  face === 'display' &&
  !isInvisible(character) &&
  !tables.display.has(character.codePointAt(0) ?? 0) &&
  tables.strong.has(character.codePointAt(0) ?? 0);

/** How wide the text is, in the unit of `size`. The same on every computer, unlike a browser. */
export function measure(text: string, face: Face, size: number): number {
  let total = 0;
  for (const character of text) {
    if (isInvisible(character)) continue;
    total += widthOf(character, face) ?? EMOJI_WIDTH;
  }
  return (total * size) / 1_000;
}

/** Characters that no printed font can draw. */
export function unsupportedCharacters(text: string): string[] {
  const found = [...text].filter(
    (character) =>
      !/\s/u.test(character) &&
      !isInvisible(character) &&
      !isPicture(character) &&
      widthOf(character, 'body') === undefined,
  );
  return [...new Set(found)];
}

const NARROW_SPACE = '\u202F';

/**
 * The words as written, with the spaces as a printer wants them. French keeps the space before
 * `! ? ; :` and inside `« »`, and nothing may break there.
 */
export function typeset(text: string, locale: string): string[] {
  const paragraphs = text
    .normalize('NFC')
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '');
  if (!locale.startsWith('fr')) return paragraphs;
  return paragraphs.map((line) =>
    line.replace(/ (?=[!?;:»])/g, NARROW_SPACE).replace(/(?<=«) /g, NARROW_SPACE),
  );
}

const graphemes = new Intl.Segmenter('nl', { granularity: 'grapheme' });

/** Breaks between words, and inside a word only when it is wider than a whole line. */
export function wrap(text: string, face: Face, size: number, width: number): string[] {
  // Letters that touch in a browser are a hair narrower or wider than the sum of their widths.
  const room = width * 0.985;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (measure(longer, face, size) <= room) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const { segment } of graphemes.segment(word)) {
      if (line && measure(line + segment, face, size) > room) {
        lines.push(line);
        line = '';
      }
      line += segment;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The largest size, up to `size`, at which the text stays on one line. */
export const fitSize = (text: string, face: Face, size: number, width: number): number =>
  Math.min(size, (size * width * 0.985) / Math.max(measure(text, face, size), 1e-6));
