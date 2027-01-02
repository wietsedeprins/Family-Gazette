import { COLUMN_GAP, type Context, heightOf, type Line, PARAGRAPH, round } from './cards.js';
import type { ContentMessage, ContentPhoto } from './content.js';
import { dayLabel } from './labels.js';
import type { Arrangement, Card, PlacedLine, PlacedPhoto, TextStyle } from './layout.js';
import { leadingOf, type WallRules } from './template.js';
import { measure, points, typeset, wrap } from './text.js';

/**
 * Hangs whole photos in rows and columns. The height of everything that hangs is `a` times its
 * width plus `b`, so one sum gives every photo its own shape while the rows still line up.
 */

/** A message, or the photos that are left of one, which hangs as one thing. */
export interface Unit {
  message: ContentMessage;
  /** 0 when it opens with the words of the message, 1 and up where it only has more photos. */
  part: number;
  photos: readonly ContentPhoto[];
}

/** Photos in frames on a wall, or on white cards on the front page. */
export type Skin = 'wall' | 'card';

interface Hung {
  unit: Unit;
  /** More than one photo: next to each other, or in two rows. */
  stacked: boolean;
  /** The part of the width that the photos take when their words hang next to them. */
  beside: number | null;
}
type Node = Hung | { row: Node[] } | { column: Node[] };

export interface Tree {
  rows: Node[];
  arrangement: Arrangement;
}

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  skin: Skin;
  /** Keeps to the top, and leaves what is over at the bottom. */
  toTop: boolean;
}

export interface Solution {
  arrangement: Arrangement;
  /** From 0 for a page that nobody would hang like this, to about 1. */
  score: number;
  places: Placement[];
  bottom: number;
}
interface Placement {
  hung: Hung;
  /** Of the photos or of the poster, without the words below it. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The words in lines, and how wide their place is. */
  words: { x: number; y: number; w: number; h: number; lines: Line[] };
}

interface Affine {
  a: number;
  b: number;
}

/** A photo that is longer than this gets more white around it instead of a frame like a ribbon. */
const SHAPE = { min: 0.42, max: 3.1 };
const POSTER_PADDING = 5;
/** Between a frame and its words. */
const WORDS_GAP = { wall: 2.4, card: 3.6 } as const;
const CARD_PADDING = 4;
const MAX_SPREAD = 9;
const MIN_WORDS = 34;
const SMALLEST_PHOTO = 19;

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const isHung = (node: Node): node is Hung => 'unit' in node;
const isPoster = ({ unit }: Hung) => unit.photos.length === 0;

/** How long a message reads, the words of the author next to a translation included. */
export const lengthOf = ({ text, original }: ContentMessage) =>
  text.length + (original ? original.text.length * 0.9 : 0);

export class Frames {
  private readonly cache = new Map<string, Line[]>();
  private readonly rules: WallRules;

  constructor(private readonly context: Context) {
    const { wall } = context.template;
    if (!wall) throw new Error('This design has no wall.');
    this.rules = wall;
  }

  /** The best way to hang these for every arrangement that fits in the room. */
  solve(units: readonly Unit[], room: Room, startsAlone: boolean): Solution[] {
    const best = new Map<Arrangement, Solution>();
    for (const tree of treesOf(units, room.skin, startsAlone)) {
      const found = this.fit(tree, room);
      const known = found && best.get(found.arrangement);
      if (found && (!known || found.score > known.score + 1e-9)) best.set(found.arrangement, found);
    }
    return [...best.values()].sort((a, b) => b.score - a.score);
  }

  /** The words below or next to a photo, or on a poster. */
  words({ message, part }: Unit, width: number, large: TextStyle): Line[] {
    const key = `${message.id} ${part} ${large} ${Math.floor(width * 2)}`;
    const known = this.cache.get(key);
    if (known) return known;
    const lines =
      part > 0
        ? this.byline(message, width)
        : [
            ...this.text(message, width, large),
            ...this.byline(message, width),
            ...this.original(message, width),
          ];
    this.cache.set(key, lines);
    return lines;
  }

  private wrapped(
    style: TextStyle,
    text: string,
    width: number,
    before: number,
    locale: string,
  ): Line[] {
    const { template, content } = this.context;
    const { face, size } = template.styles[style];
    const lang = locale === content.locale ? {} : { lang: locale };
    return wrap(text, face, points(size), Math.floor(width * 2) / 2).map((part, at) => ({
      style,
      text: part,
      height: leadingOf(template, style),
      before: at === 0 ? before : 0,
      ...lang,
    }));
  }

  private byline(message: ContentMessage, width: number): Line[] {
    const { locale } = this.context.content;
    const words = `${message.authorName}, ${dayLabel(message.date, locale)}`;
    return this.wrapped('byline', words, width, 1.2, locale);
  }

  private text(message: ContentMessage, width: number, large: TextStyle): Line[] {
    const { headline } = this.context.content.choices;
    const { textLocale } = message;
    const lines: Line[] = [];
    if (headline?.messageId === message.id && headline.text !== message.text) {
      const words = typeset(headline.text, textLocale).join(' ');
      lines.push(...this.wrapped('headline', words, width, 0, textLocale));
    }
    lines.push(...this.paragraphs(message, width, large, lines.length > 0));
    return lines;
  }

  /** A short message in large letters; of a longer one only the first sentence. */
  private paragraphs(
    { text, textLocale }: ContentMessage,
    width: number,
    large: TextStyle,
    titled: boolean,
  ): Line[] {
    const short = text.length <= 120;
    return typeset(text, textLocale).flatMap((paragraph, at) => {
      if (short) return this.wrapped(large, paragraph, width, PARAGRAPH, textLocale);
      const opening = at === 0 && !titled ? openingOf(paragraph) : undefined;
      const rest = opening ? paragraph.slice(opening.length + 1) : paragraph;
      return [
        ...(opening ? this.wrapped(large, opening, width, 0, textLocale) : []),
        ...this.wrapped('body', rest, width, PARAGRAPH, textLocale),
      ];
    });
  }

  private original({ original }: ContentMessage, width: number): Line[] {
    if (!original) return [];
    return typeset(original.text, original.locale).flatMap((paragraph) =>
      this.wrapped('original', paragraph, width, PARAGRAPH, original.locale),
    );
  }

  /** All the words of a long message: what goes over the full width, and what goes in columns. */
  article(message: ContentMessage, full: number, column: number): { title: Line[]; rest: Line[] } {
    const { headline } = this.context.content.choices;
    const { text, textLocale } = message;
    const [first = '', ...others] = typeset(text, textLocale);
    const named = headline?.messageId === message.id && headline.text !== text;
    const opening = named ? undefined : openingOf(first);
    const title = named
      ? this.wrapped('headline', typeset(headline.text, textLocale).join(' '), full, 0, textLocale)
      : opening
        ? this.wrapped('lead', opening, full, 0, textLocale)
        : [];
    const body = [opening ? first.slice(opening.length + 1) : first, ...others].filter(Boolean);
    return {
      title,
      rest: [
        ...body.flatMap((paragraph) =>
          this.wrapped('body', paragraph, column, PARAGRAPH, textLocale),
        ),
        ...this.byline(message, column),
        ...this.original(message, column),
      ],
    };
  }

  /** From the outside of a frame to the photo. */
  private rim(skin: Skin): number {
    return skin === 'wall' ? this.rules.border + this.rules.mat : 0;
  }

  frameShape({ width, height }: ContentPhoto): number {
    return clamp(width / height, SHAPE.min, SHAPE.max);
  }

  frame(photo: ContentPhoto, skin: Skin): Affine {
    const a = 1 / this.frameShape(photo);
    return { a, b: 2 * this.rim(skin) * (1 - a) };
  }

  private cluster(hung: Hung, skin: Skin): Affine {
    const frames = hung.unit.photos.map((photo) => this.frame(photo, skin));
    const gap = this.innerGap(skin);
    if (frames.length === 0) return { a: 1 / posterShape(hung.unit.message), b: 0 };
    const rows = hung.stacked ? inTwo(frames) : [frames];
    return inColumn(
      rows.map((row) => inRow(row, gap.x)),
      gap.y,
    );
  }

  private innerGap(skin: Skin) {
    return skin === 'wall' ? { x: this.rules.gapX, y: this.rules.gapY - 1 } : { x: 2, y: 2 };
  }
  private gap(skin: Skin) {
    return skin === 'wall'
      ? { x: this.rules.gapX, y: this.rules.gapY }
      : { x: this.context.template.gutter, y: this.context.template.rowGap };
  }

  private affine(node: Node, skin: Skin, caps: ReadonlyMap<Unit, number>): Affine {
    const gap = this.gap(skin);
    if (!isHung(node)) {
      const inside = 'row' in node ? node.row : node.column;
      const parts = inside.map((child) => this.affine(child, skin, caps));
      return 'row' in node ? inRow(parts, gap.x) : inColumn(parts, gap.y);
    }
    const inner = this.cluster(node, skin);
    if (isPoster(node)) return inner;
    const padding = skin === 'card' ? CARD_PADDING : 0;
    const part = node.beside ?? 1;
    const cap = node.beside ? 0 : (caps.get(node.unit) ?? 0) + WORDS_GAP[skin];
    return { a: inner.a * part, b: inner.b - 2 * padding * part * inner.a + 2 * padding + cap };
  }

  private lay(
    node: Node,
    at: { x: number; y: number; w: number },
    skin: Skin,
    caps: ReadonlyMap<Unit, number>,
  ): (Hung & { x: number; y: number; w: number; h: number })[] {
    const { a, b } = this.affine(node, skin, caps);
    const h = a * at.w + b;
    if (isHung(node)) return [{ ...node, ...at, h }];
    const gap = this.gap(skin);
    if ('column' in node) {
      let y = at.y;
      return node.column.flatMap((child) => {
        const own = this.affine(child, skin, caps);
        const placed = this.lay(child, { x: at.x, y, w: at.w }, skin, caps);
        y += own.a * at.w + own.b + gap.y;
        return placed;
      });
    }
    let x = at.x;
    return node.row.flatMap((child) => {
      const own = this.affine(child, skin, caps);
      const w = (h - own.b) / own.a;
      const placed = this.lay(child, { x, y: at.y, w }, skin, caps);
      x += w + gap.x;
      return placed;
    });
  }

  /** Whether a word is wider than its place in this size, so that it would go on a next line. */
  private breaksWords({ message }: Unit, width: number, style: TextStyle): boolean {
    const { face, size } = this.context.template.styles[style];
    return message.text
      .split(/\s+/)
      .some((word) => measure(word, face, points(size)) > (width - 0.5) * 0.985);
  }

  private largeFor(width: number, skin: Skin, alone: boolean): TextStyle {
    if (skin === 'card' && alone) return 'lead';
    return width >= 84 ? 'feature' : 'story';
  }

  private fit(tree: Tree, room: Room): Solution | undefined {
    const { skin } = room;
    const gap = this.gap(skin);
    const padding = skin === 'card' ? CARD_PADDING : 0;
    const gaps = gap.y * (tree.rows.length - 1);
    const leaves = tree.rows.flatMap(leavesOf);
    const below = leaves.flatMap((leaf) => (leaf.beside || isPoster(leaf) ? [] : [leaf.unit]));
    const caps = new Map<Unit, number>(below.map((unit) => [unit, 8]));
    // Photos next to each other get the same room for their words, so their frames line up.
    const mates = tree.rows.map((row) =>
      'row' in row && row.row.every(isHung)
        ? row.row.flatMap(({ unit }) => (caps.has(unit) ? [unit] : []))
        : [],
    );
    const textOf = (leaf: Hung, w: number) =>
      this.words(leaf.unit, w - 2 * padding - 1, this.largeFor(w, skin, leaves.length === 1));

    let rows: ReturnType<Frames['lay']>[];
    let width = room.w;
    for (let turn = 0; ; turn += 1) {
      const sums = tree.rows.map((row) => this.affine(row, skin, caps));
      const a = sum(sums.map((row) => row.a));
      const b = sum(sums.map((row) => row.b)) + gaps;
      width = Math.min(room.w, (room.h - b) / a);
      if (width < 40) return undefined;
      rows = tree.rows.map((row) => this.lay(row, { x: 0, y: 0, w: width }, skin, caps));
      if (rows.flat().some(({ w }) => w < MIN_WORDS + 2 * padding)) return undefined;
      const wanted = new Map(
        rows
          .flat()
          .filter(({ unit }) => caps.has(unit))
          .map((leaf) => [leaf.unit, heightOf(textOf(leaf, leaf.w))] as const),
      );
      let settled = true;
      for (const row of mates) {
        const highest = Math.max(0, ...row.map((unit) => wanted.get(unit) ?? 0));
        for (const unit of row) wanted.set(unit, highest);
      }
      for (const [unit, want] of wanted) {
        const had = caps.get(unit) ?? 0;
        if (want > had + 1e-6) settled = false;
        // At first the room follows the words; later it only grows, so this ends.
        caps.set(unit, turn < 3 ? want : Math.max(had, want));
        if (turn < 3 && want < had - 1e-6) settled = false;
      }
      if (settled) break;
      if (turn > 14) return undefined;
    }

    const heights = rows.map((row) => Math.max(...row.map(({ y, h }) => y + h)));
    const left = Math.max(0, room.h - sum(heights) - gaps);
    const spread = rows.length > 1 ? Math.min(MAX_SPREAD, left / (rows.length - 1)) : 0;
    const rest = left - spread * (rows.length - 1);
    let y = room.y + (room.toTop ? 0 : rest * 0.42);
    const start = room.x + (room.w - width) / 2;
    const places: Placement[] = [];
    for (const [at, row] of rows.entries()) {
      for (const leaf of row) {
        const placed = this.settle(
          leaf,
          { x: start + leaf.x, y: y + leaf.y },
          caps,
          room,
          leaves.length === 1,
        );
        if (!placed) return undefined;
        places.push(placed);
      }
      y += (heights[at] ?? 0) + gap.y + spread;
    }
    const rim = 2 * this.rim(skin);
    const isStamp = places.some(({ hung, ...at }) =>
      this.hangPhotos(hung.unit.photos, hung.stacked, at, skin).some(
        ({ frame }) => frame && Math.min(frame.w, frame.h) - rim < SMALLEST_PHOTO,
      ),
    );
    // Only when nothing else fits, as with four very wide photos in one message.
    const score = scoreOf(places, room, rest) - (isStamp ? 2 : 0);
    return { arrangement: inPractice(tree, places), places, score, bottom: y - gap.y - spread };
  }

  /** Where the photos and the words of one unit go, or nothing when the words do not fit. */
  private settle(
    leaf: Hung & { w: number; h: number },
    { x, y }: { x: number; y: number },
    caps: ReadonlyMap<Unit, number>,
    { skin }: Room,
    alone: boolean,
  ): Placement | undefined {
    const { unit, stacked, beside, w, h } = leaf;
    const hung = { unit, stacked, beside };
    const padding = skin === 'card' ? CARD_PADDING : 0;
    if (isPoster(leaf)) {
      const inset = this.rim(skin) / 2 + POSTER_PADDING;
      const room = { w: w - 2 * inset, h: h - 2 * inset };
      for (const large of ['lead', 'feature', 'story'] as const) {
        if (large === 'lead' && w < 84) continue;
        if (large !== 'story' && this.breaksWords(unit, room.w, large)) continue;
        const lines = this.words(unit, room.w, large);
        const needed = heightOf(lines);
        if (needed > room.h) continue;
        const words = { x: x + inset, y: y + (h - needed) / 2, w: room.w, h: needed, lines };
        return { hung, x, y, w, h, words };
      }
      return undefined;
    }
    const inner = { x: x + padding, y: y + padding, w: w - 2 * padding };
    if (beside === null) {
      const cap = caps.get(unit) ?? 0;
      const lines = this.words(unit, inner.w - 1, this.largeFor(w, skin, alone));
      const height = h - 2 * padding - cap - WORDS_GAP[skin];
      const words = { x: inner.x + 0.5, y: inner.y + height + WORDS_GAP[skin], w: inner.w - 1 };
      return { hung, ...inner, h: height, words: { ...words, h: cap, lines } };
    }
    const photos = inner.w * beside;
    const gap = COLUMN_GAP - 1;
    const room = inner.w - photos - gap - 1;
    const height = h - 2 * padding;
    if (room < MIN_WORDS) return undefined;
    for (const large of ['lead', 'feature', 'story'] as const) {
      if (large === 'lead' && room < 60) continue;
      if (large !== 'story' && this.breaksWords(unit, room, large)) continue;
      const lines = this.words(unit, room, large);
      const needed = heightOf(lines);
      if (needed > height) continue;
      const words = { x: inner.x + photos + gap, y: inner.y + (height - needed) / 2, w: room };
      return { hung, ...inner, w: photos, h: height, words: { ...words, h: needed, lines } };
    }
    return undefined;
  }

  card({ hung, words, ...at }: Placement, skin: Skin, tone: number, part: number): Card {
    const { unit, stacked } = hung;
    const padding = skin === 'card' && !isPoster(hung) ? CARD_PADDING : 0;
    const right = Math.max(at.x + at.w, words.x + words.w + (padding ? 0.5 : 0));
    const bottom = isPoster(hung)
      ? at.y + at.h
      : Math.max(at.y + at.h, hung.beside ? 0 : words.y + words.h);
    return {
      x: round(at.x - padding),
      y: round(at.y - padding),
      w: round(right - at.x + 2 * padding),
      h: round(bottom - at.y + 2 * padding),
      messageId: unit.message.id,
      part,
      tone,
      ...(isPoster(hung) && { poster: true as const }),
      photos: this.hangPhotos(unit.photos, stacked, at, skin),
      lines: linesAt(words.lines, words),
    };
  }

  private hangPhotos(
    photos: readonly ContentPhoto[],
    stacked: boolean,
    { x, y, w }: { x: number; y: number; w: number },
    skin: Skin,
  ): PlacedPhoto[] {
    const gap = this.innerGap(skin);
    let top = y;
    return (stacked ? inTwo(photos) : [photos]).flatMap((row) => {
      const parts = row.map((photo) => this.frame(photo, skin));
      const whole = inRow(parts, gap.x);
      const h = whole.a * w + whole.b;
      let left = x;
      const placed = row.map((photo, at) => {
        const own = parts[at] ?? whole;
        const width = (h - own.b) / own.a;
        const frame = this.photoIn(photo, { x: left, y: top, w: width, h }, skin);
        left += width + gap.x;
        return frame;
      });
      top += h + gap.y;
      return placed;
    });
  }

  /** The whole photo in the middle of its frame: never cut, and never stretched. */
  photoIn(
    photo: ContentPhoto,
    frame: { x: number; y: number; w: number; h: number },
    skin: Skin,
  ): PlacedPhoto {
    const rim = this.rim(skin);
    const [w, h] = [frame.w - 2 * rim, frame.h - 2 * rim];
    const scale = Math.min(w / photo.width, h / photo.height);
    const [width, height] = [photo.width * scale, photo.height * scale];
    return {
      x: round(frame.x + (frame.w - width) / 2),
      y: round(frame.y + (frame.h - height) / 2),
      w: round(width),
      h: round(height),
      mediaId: photo.mediaId,
      focusX: 0.5,
      focusY: 0.5,
      frame: { x: round(frame.x), y: round(frame.y), w: round(frame.w), h: round(frame.h) },
    };
  }
}

/** Lines below each other, from a place on the page. */
export function linesAt(
  lines: readonly Line[],
  { x, y, w }: { x: number; y: number; w: number },
): PlacedLine[] {
  let top = y;
  return lines.map(({ style, text, height, before, lang }, at) => {
    if (at > 0) top += before;
    const line = { x: round(x), y: round(top), w: round(w), style, text, ...(lang && { lang }) };
    top += height;
    return line;
  });
}

const openingOf = (paragraph: string) => /^.{12,110}?[.!?…](?= )/u.exec(paragraph)?.[0];

/** Words need the more height the more there are. */
function posterShape(message: ContentMessage): number {
  const length = lengthOf(message);
  return length <= 90 ? 1.9 : length <= 170 ? 1.4 : length <= 280 ? 1.05 : 0.85;
}

/** The first one above two others, or two above two. */
const inTwo = <T>(items: readonly T[]): (readonly T[])[] => {
  const first = Math.max(1, items.length - 2);
  return [items.slice(0, first), items.slice(first)].filter((row) => row.length > 0);
};

const inColumn = (parts: readonly Affine[], gap: number): Affine => ({
  a: sum(parts.map(({ a }) => a)),
  b: sum(parts.map(({ b }) => b)) + gap * (parts.length - 1),
});
/** Everything in a row gets the same height, and takes the width that goes with it. */
function inRow(parts: readonly Affine[], gap: number): Affine {
  const total = sum(parts.map(({ a }) => 1 / a));
  return {
    a: 1 / total,
    b: (sum(parts.map(({ a, b }) => b / a)) - gap * (parts.length - 1)) / total,
  };
}

const leavesOf = (node: Node): Hung[] =>
  isHung(node) ? [node] : ('row' in node ? node.row : node.column).flatMap(leavesOf);

/** One photo above or below all others that takes the page is a large one, in any arrangement. */
function inPractice({ arrangement, rows }: Tree, places: readonly Placement[]): Arrangement {
  if (arrangement !== 'wall' || places.length < 3) return arrangement;
  const areas = places.map(({ w, h }) => w * h);
  const ends = [rows[0], rows.at(-1)].map((row) => row !== undefined && isHung(row));
  const largest = Math.max(ends[0] ? (areas[0] ?? 0) : 0, ends[1] ? (areas.at(-1) ?? 0) : 0);
  return largest > 0.4 * sum(areas) ? 'large' : 'wall';
}

/** A page is good when the photos take most of it, and none of them is a stamp. */
function scoreOf(places: readonly Placement[], room: Room, rest: number): number {
  // Paper without words does nothing for a page, however large it is.
  const filled = ({ w, h, words, hung }: Placement) =>
    w * h * (isPoster(hung) ? Math.min(1, 0.25 + (1.3 * words.h) / h) : 1);
  const area = sum(places.map(filled)) / (room.w * room.h);
  // A photo smaller than a playing card is hard to see for who reads this.
  const stamps = places.map(({ w, h, hung: { unit } }) => {
    const side = Math.min(w, h) / (unit.photos.length > 2 ? 2 : unit.photos.length > 1 ? 1.5 : 1);
    return Math.max(0, 62 - side) / 62;
  });
  const small = sum(stamps) / stamps.length + Math.max(...stamps) * 0.5;
  const towers = sum(places.map(({ words }) => Math.max(0, words.lines.length - 6) * 0.025));
  // One thing for the eye to start with.
  const areas = places.map(({ w, h }) => w * h).sort((a, b) => b - a);
  const focus = areas.length > 2 && (areas[0] ?? 0) > 1.5 * (areas[1] ?? 0) ? 0.03 : 0;
  return area * 1.25 - small * 0.6 - towers - (rest / room.h) * 0.2 + focus;
}

/** All ways to put so many things in rows of at most `most`. */
function rowsOf(count: number, most: number): number[][] {
  if (count === 0) return [[]];
  return Array.from({ length: Math.min(count, most) }, (_, at) => at + 1).flatMap((first) =>
    rowsOf(count - first, most).map((others) => [first, ...others]),
  );
}

const besideOf = ({ photos }: Unit) => {
  const [first] = photos;
  const ratio = first ? first.width / first.height : 1;
  return ratio * photos.length >= 0.95 ? 0.62 : 0.5;
};

/** Every arrangement that we have a name for, with the units in the order of the gazette. */
function treesOf(units: readonly Unit[], skin: Skin, startsAlone: boolean): Tree[] {
  const nested = skin === 'wall' && units.length <= 5;
  const several = units.some(({ photos }) => photos.length > 1);
  const trees: Tree[] = [];
  for (const stacked of several ? [false, true] : [false]) {
    const leaf = (unit: Unit, beside: number | null = null): Hung => ({
      unit,
      stacked: stacked && unit.photos.length > 1,
      beside,
    });
    for (const counts of rowsOf(units.length, units.length > 6 ? 3 : 4)) {
      if (startsAlone && counts[0] !== 1) continue;
      if (counts.length > 4) continue;
      let at = 0;
      const choices = counts.map((count) => {
        const own = units.slice(at, (at += count));
        const row = own.map((unit) => leaf(unit));
        const [one, two, three, four] = row;
        if (!two) {
          const [unit] = own;
          const beside = unit && unit.photos.length > 0 && unit.part === 0;
          return [...row, ...(beside ? [leaf(unit, besideOf(unit))] : [])];
        }
        const ways: Node[] = [{ row }];
        if (nested && one && three && !four) {
          ways.push({ row: [one, { column: [two, three] }] });
          ways.push({ row: [{ column: [one, two] }, three] });
        }
        if (nested && one && three && four) {
          ways.push({ row: [one, { column: [two, { row: [three, four] }] }] });
          ways.push({ row: [{ column: [one, two] }, { column: [three, four] }] });
        }
        return ways;
      });
      const all = choices.reduce<Node[][]>(
        (made, ways) => made.flatMap((rows) => ways.map((way) => [...rows, way])),
        [[]],
      );
      for (const rows of all) trees.push({ rows, arrangement: nameOf(rows, counts) });
    }
  }
  return trees;
}

function nameOf(rows: readonly Node[], counts: readonly number[]): Arrangement {
  const isMixed = rows.some((row) => 'row' in row && !row.row.every(isHung));
  if (isMixed) return 'mixed';
  const [first, last] = [counts[0], counts.at(-1)];
  if (counts.length === 1) {
    const [only] = rows;
    if (first !== 1) return 'wall';
    return only && isHung(only) && only.beside ? 'reading' : 'large';
  }
  if (counts.every((count) => count === 1)) return 'down';
  if (counts.length === 2 && (first === 1 || last === 1)) return 'large';
  return first === 1 && last === 1 ? 'down' : 'wall';
}
