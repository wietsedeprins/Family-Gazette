import type { ContentMessage, ContentPhoto, ContentSnapshot } from './content.js';
import { dayLabel } from './labels.js';
import type { Card, PlacedLine, PlacedPhoto, TextStyle } from './layout.js';
import { leadingOf, type Template } from './template.js';
import { points, typeset, wrap } from './text.js';

export interface Context {
  template: Template;
  content: ContentSnapshot;
}

/** A line of text that still needs a place. */
export interface Line {
  style: TextStyle;
  text: string;
  height: number;
  /** White above it, which falls away at the top of a column. */
  before: number;
  lang?: string;
}

/** A message, or what is left of one, as it would look in a card of this width. */
export interface Draft {
  message: ContentMessage;
  part: number;
  width: number;
  photos: ContentPhoto[];
  columns: Line[][];
  /** Photo on the left and words on the right, for a card as wide as the page. */
  beside: boolean;
  min: number;
  ideal: number;
  max: number;
}

export const round = (value: number) => Math.round(value * 1_000) / 1_000;
export const COLUMN_GAP = 7;
export const PARAGRAPH = 2.2;

export const heightOf = (lines: readonly Line[]) =>
  lines.reduce((total, line, at) => total + line.height + (at === 0 ? 0 : line.before), 0);

/** How many thirds of the page a message needs to look right. */
export function sizeOf({ text, original, photos }: ContentMessage): 1 | 2 | 3 {
  const words = text.length + (original ? original.text.length * 0.7 : 0);
  if (words <= 150 && photos.length <= 1) return 1;
  return words <= 330 && photos.length <= 2 ? 2 : 3;
}

/** The words of a message in lines. A long one opens with its first sentence in large letters. */
function linesOf(
  { template, content }: Context,
  message: ContentMessage,
  width: number,
  large: TextStyle,
): Line[] {
  const lines: Line[] = [];
  const add = (style: TextStyle, text: string, before: number, locale: string) => {
    const { face, size } = template.styles[style];
    const lang = locale === content.locale ? {} : { lang: locale };
    wrap(text, face, points(size), width).forEach((part, at) =>
      lines.push({
        style,
        text: part,
        height: leadingOf(template, style),
        before: at === 0 ? before : 0,
        ...lang,
      }),
    );
  };

  const { headline } = content.choices;
  if (headline?.messageId === message.id && headline.text !== message.text) {
    add('headline', typeset(headline.text, message.textLocale).join(' '), 0, message.textLocale);
  }
  const paragraphs = typeset(message.text, message.textLocale);
  const short = message.text.length <= 190;
  paragraphs.forEach((paragraph, at) => {
    if (short) return add(large, paragraph, PARAGRAPH, message.textLocale);
    const opening =
      at === 0 && lines.length === 0 && /^.{12,110}?[.!?…](?= )/u.exec(paragraph)?.[0];
    if (opening) add(large, opening, 0, message.textLocale);
    const rest = opening ? paragraph.slice(opening.length + 1) : paragraph;
    add('body', rest, PARAGRAPH, message.textLocale);
  });
  add(
    'byline',
    `${message.authorName}, ${dayLabel(message.date, content.locale)}`,
    1.6,
    content.locale,
  );
  if (message.original) {
    for (const paragraph of typeset(message.original.text, message.original.locale)) {
      add('original', paragraph, PARAGRAPH, message.original.locale);
    }
  }
  return lines;
}

/** Fills the columns evenly, without leaving a last line alone at the top of one. */
export function intoColumns(lines: Line[], count: number): Line[][] {
  if (count === 1) return [lines];
  for (let room = heightOf(lines) / count; ; room += 1) {
    const columns = fill(lines, count, room);
    if (columns.flat().length === lines.length) return columns;
  }
}

export function fill(lines: readonly Line[], count: number, room: number): Line[][] {
  const columns: Line[][] = [];
  let at = 0;
  while (columns.length < count && at < lines.length) {
    const column: Line[] = [];
    for (
      let next = lines[at];
      next && heightOf([...column, next]) <= room + 1e-6;
      next = lines[at]
    ) {
      column.push(next);
      at += 1;
    }
    if (column.length === 0) break;
    columns.push(column);
  }
  return columns;
}

const rowsOf = (count: number): number[] => {
  if (count <= 3) return count === 3 ? [1, 2] : count === 0 ? [] : [count];
  const rows = Array.from({ length: Math.ceil(count / 3) }, () => 3);
  // 4 photos become 2 and 2, 5 become 2 and 3, 7 become 2, 2 and 3.
  for (let short = rows.length * 3 - count, at = 0; short > 0; short -= 1, at += 1) rows[at] = 2;
  return rows;
};

const photoFactor = { photo_first: 1, even: 0.85, text_first: 0.68 } as const;

/** How high the photos may be together, for a card of this width. */
function photoHeights({ content }: Context, photos: readonly ContentPhoto[], width: number) {
  const [first] = photos;
  if (!first) return { min: 0, ideal: 0, max: 0 };
  const factor = photoFactor[content.choices.template];
  if (photos.length === 1) {
    const natural = (width * first.height) / first.width;
    const ideal = Math.min(Math.max(natural, width * 0.5), width * 1.05) * factor;
    return {
      min: Math.min(ideal, width * 0.4),
      ideal,
      max: Math.max(ideal, Math.min(natural * 1.3, width * 1.25)),
    };
  }
  const rows = rowsOf(photos.length).length;
  const ideal = width * 0.42 * rows * factor;
  return { min: ideal * 0.6, ideal, max: ideal * 1.4 };
}

export function draft(
  context: Context,
  message: ContentMessage,
  width: number,
  role: 'lead' | 'full' | 'half' | 'third',
): Draft {
  const { padding } = context.template;
  const inner = width - 2 * padding;
  const { photos } = message;
  const large = role === 'lead' ? 'lead' : role === 'third' ? 'story' : 'feature';
  const wide = role === 'full';
  const beside = wide && photos.length > 0 && photos.length <= 2 && message.text.length <= 420;
  const column = (inner - COLUMN_GAP) / 2;

  if (beside) {
    const columns = [linesOf(context, message, column - padding, large)];
    const text = heightOf(columns[0] ?? []) + 2 * padding;
    const natural = photoHeights(context, photos, column);
    const min = Math.max(text, natural.min);
    return {
      message,
      part: 0,
      width,
      photos,
      columns,
      beside,
      min: min + 2 * padding,
      ideal: Math.max(text, natural.ideal) + 2 * padding,
      max: Math.max(text, natural.max) + 2 * padding,
    };
  }

  const two = (role === 'full' || role === 'lead') && message.text.length > 190;
  const lines = linesOf(context, message, two ? column : inner, two ? 'feature' : large);
  const columns = intoColumns(lines, two ? 2 : 1);
  return stacked(context, { message, part: 0, width, photos, columns });
}

function stacked(
  context: Context,
  base: Pick<Draft, 'message' | 'part' | 'width' | 'photos' | 'columns'>,
): Draft {
  const { padding } = context.template;
  const text = Math.max(0, ...base.columns.map(heightOf));
  const around = 2 * padding + text + (base.photos.length > 0 ? padding : 0);
  const heights = photoHeights(context, base.photos, base.width - 2 * padding);
  return {
    ...base,
    beside: false,
    min: around + heights.min,
    ideal: around + heights.ideal,
    max: around + heights.max,
  };
}

/**
 * Cuts a message that is higher than the room. Gives nothing when that would look like a mistake;
 * with `force`, on a page that is still empty, it always gives a start that fits.
 */
export function split(
  context: Context,
  whole: Draft,
  room: number,
  force = false,
): [Draft, Draft] | undefined {
  const { padding } = context.template;
  const inner = room - 2 * padding;
  const lines = whole.columns.flat();
  const count = whole.beside ? 2 : whole.columns.length;
  const lowest = (photos: readonly ContentPhoto[]) =>
    photos.length > 0 ? photoHeights(context, photos, whole.width - 2 * padding).min : 0;

  let shown = whole.photos.length;
  if (force) while (shown > 1 && lowest(whole.photos.slice(0, shown)) > inner) shown -= 1;
  const photos = whole.photos.slice(0, shown);
  const allPhotos = shown === whole.photos.length;
  const forText = allPhotos ? inner - lowest(photos) - (shown > 0 ? padding : 0) : 0;
  // A few lines on their own, here or there, look like a mistake.
  const columns = fill(lines.slice(0, Math.max(0, lines.length - 3)), count, forText);
  const taken = columns.flat().length;
  if (taken < 4) {
    if (!force || shown === 0) return undefined;
    columns.length = 0;
  }
  const placed = columns.flat().length;
  const rest = { message: whole.message, width: whole.width };
  return [
    stacked(context, { ...rest, part: whole.part, photos, columns }),
    stacked(context, {
      ...rest,
      part: whole.part + 1,
      photos: whole.photos.slice(shown),
      columns: intoColumns(lines.slice(placed), count),
    }),
  ];
}

function placePhotos(
  { content }: Context,
  photos: readonly ContentPhoto[],
  { x, y, w, h }: { x: number; y: number; w: number; h: number },
  gap: number,
): PlacedPhoto[] {
  const rows = rowsOf(photos.length);
  const height = (h - gap * (rows.length - 1)) / rows.length;
  let at = 0;
  return rows.flatMap((count, row) =>
    photos.slice(at, (at += count)).map((photo, column) => {
      const width = (w - gap * (count - 1)) / count;
      const crop = content.choices.crops.find(({ mediaId }) => mediaId === photo.mediaId);
      return {
        x: round(x + column * (width + gap)),
        y: round(y + row * (height + gap)),
        w: round(width),
        h: round(height),
        mediaId: photo.mediaId,
        focusX: crop?.focusX ?? 0.5,
        // Faces are in the upper half more often than in the lower one.
        focusY: crop?.focusY ?? (photo.height > photo.width ? 0.4 : 0.5),
      };
    }),
  );
}

/** Gives a card its final place. The photos take what the words leave. */
export function place(
  context: Context,
  { message, part, width, photos, columns, beside }: Draft,
  at: { x: number; y: number; h: number },
  tone: number,
): Card {
  const { padding } = context.template;
  const inner = width - 2 * padding;
  const column = (inner - COLUMN_GAP) / 2;
  const text = Math.max(0, ...columns.map(heightOf));
  const photoHeight = beside
    ? at.h - 2 * padding
    : at.h - 2 * padding - text - (photos.length > 0 && text > 0 ? padding : 0);
  const placed = photos.length
    ? placePhotos(
        context,
        photos,
        { x: at.x + padding, y: at.y + padding, w: beside ? column : inner, h: photoHeight },
        padding / 2,
      )
    : [];
  // Words without a photo hang in the middle, like a poster.
  const centred = beside || photos.length === 0;
  const top = centred ? at.y + (at.h - text) / 2 : at.y + padding + photoHeight + padding;
  const lineWidth = beside ? column - padding : columns.length > 1 ? column : inner;
  const lines = columns.flatMap((lines, index): PlacedLine[] => {
    let y = top;
    const x = at.x + padding + (beside ? column + COLUMN_GAP : index * (column + COLUMN_GAP));
    return lines.map(({ style, text, height, before, lang }, row) => {
      if (row > 0) y += before;
      const line = {
        x: round(x),
        y: round(y),
        w: round(lineWidth),
        style,
        text,
        ...(lang && { lang }),
      };
      y += height;
      return line;
    });
  });
  return {
    x: round(at.x),
    y: round(at.y),
    w: round(width),
    h: round(at.h),
    messageId: message.id,
    part,
    tone,
    photos: placed,
    lines,
  };
}
