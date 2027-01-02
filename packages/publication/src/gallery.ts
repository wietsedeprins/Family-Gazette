import { COLUMN_GAP, type Context, fill, heightOf, intoColumns, type Line } from './cards.js';
import type { ContentMessage } from './content.js';
import {
  Frames,
  lengthOf,
  linesAt,
  type Room,
  type Skin,
  type Solution,
  type Unit,
} from './frames.js';
import type { Arrangement, Card, Hanging, Page } from './layout.js';
import { arrangements } from './layout.js';
import type { PrintSpec } from './spec.js';

/** Words longer than this read better in columns than below a photo or on a poster. */
const READING = { withPhoto: 230, without: 420 };
const PHOTOS_TOGETHER = 4;
const MOST = { units: 5, posters: 8, photos: 7 };
/** Less than this at the bottom of a page stays empty. */
const WORTHWHILE = 75;
/** What a page costs, next to how good it looks. Less for a family that wants large photos. */
const pagePrice = { photo_first: 0.75, even: 1, text_first: 1.5 } as const;
/** A page may look this much less good when a person asks for it. */
const ACCEPTABLE = { less: 0.7, least: 0 };
const WASTE = 1.6;
const SAME_AGAIN = 0.05;

type Loose = Omit<Page, 'number'>;
type Chapter = NonNullable<Page['chapter']>;
type Piece = { reading: ContentMessage } | { units: Unit[] };

interface Article {
  cards: Omit<Card, 'tone'>[];
  bottom: number;
}

/** Puts messages on pages, and picks the arrangement of each page that suits its photos best. */
export class Gallery {
  readonly pages: Loose[] = [];
  private readonly frames: Frames;
  private readonly parts = new Map<string, number>();
  private tone = 0;
  private before: Arrangement | undefined;
  /** The page that an article ended on, as long as there is room below it. */
  private open: { page: Loose; y: number } | undefined;

  constructor(
    private readonly context: Context,
    private readonly spec: PrintSpec,
    private chapter: Chapter | null,
    private readonly front: boolean,
    /** How many pages come before these. */
    private readonly offset = 0,
  ) {
    this.frames = new Frames(context);
  }

  add(messages: readonly ContentMessage[]): void {
    const pieces = piecesOf(messages);
    pieces.forEach((piece, at) => {
      if ('units' in piece) return this.hang(piece.units);
      const next = pieces[at + 1];
      this.read(piece.reading, next && 'units' in next ? next.units : []);
    });
  }

  /** What comes next starts on a new page. */
  close(): void {
    this.open = undefined;
  }

  private get isFront(): boolean {
    return this.front && this.pages.length === 0;
  }

  /** The room on the next page. */
  private room(): Room {
    const { template } = this.context;
    const { trimWidthMm, trimHeightMm } = this.spec;
    const wall = template.wall;
    if (!wall) throw new Error('This design has no wall.');
    const x = template.margin;
    const w = trimWidthMm - 2 * x;
    if (this.isFront) {
      const h = trimHeightMm - template.frontTop - template.bottom;
      return { x, w, y: template.frontTop, h, skin: 'card', toTop: true };
    }
    const y = this.chapter ? wall.chapterTop : wall.top;
    return { x, w, y, h: trimHeightMm - y - wall.bottom, skin: 'wall', toTop: false };
  }

  private later(): Room {
    const { chapter } = this;
    this.chapter = null;
    const room = this.room();
    this.chapter = chapter;
    return room;
  }

  /** Spreads the units over pages so that all pages together look best, and none is wasted. */
  private hang(units: Unit[]): void {
    const price = pagePrice[this.context.content.choices.template];
    const first = this.room();
    const normal: Room = this.isFront ? this.wallRoom() : this.later();
    const rest = this.open && this.restOf(this.open.y);
    const solve = (from: number, to: number, room: Room) =>
      this.frames.solve(units.slice(from, to), room, room.skin === 'card');

    // From the last unit back: the best way to hang everything from here on.
    const best: { cost: number; to: number }[] = Array.from({ length: units.length + 1 }, () => ({
      cost: 0,
      to: units.length,
    }));
    const from = (at: number, room: Room, paid: number) => {
      let found: { cost: number; to: number } | undefined;
      for (let to = at + 1; to <= units.length && belongTogether(units.slice(at, to)); to += 1) {
        const [top] = solve(at, to, room);
        if (!top) continue;
        const cost = paid + 2 * (1.05 - top.score) + (best[to]?.cost ?? 0);
        if (!found || cost < found.cost - 1e-9) found = { cost, to };
      }
      return found;
    };
    for (let at = units.length - 1; at > 0; at -= 1) {
      const found = from(at, normal, price);
      if (!found) throw new Error('A message fits on no page.');
      best[at] = found;
    }

    let at = 0;
    const onNew = from(0, first, price);
    const below = rest && from(0, rest, 0);
    // What stays empty below an article is paper that we paid for.
    const waste = rest ? (rest.h / normal.h) * WASTE : 0;
    if (rest && below && this.open && (!onNew || below.cost <= onNew.cost + waste)) {
      const [top] = solve(0, below.to, rest);
      if (top) this.addBelow(this.open.page, top, rest);
      at = below.to;
    }
    this.open = undefined;
    while (at < units.length) {
      const isFirst = at === 0;
      const to = isFirst ? onNew?.to : best[at]?.to;
      if (!to) throw new Error('A message fits on no page.');
      const room = this.room();
      const own = units.slice(at, to);
      this.put(own, this.frames.solve(own, room, room.skin === 'card'), room);
      at = to;
    }
  }

  private wallRoom(): Room {
    const { wall, margin: x } = this.context.template;
    if (!wall) throw new Error('This design has no wall.');
    const { trimWidthMm, trimHeightMm } = this.spec;
    const h = trimHeightMm - wall.top - wall.bottom;
    return { x, w: trimWidthMm - 2 * x, y: wall.top, h, skin: 'wall', toTop: false };
  }

  private restOf(y: number): Room | undefined {
    return this.lastRoom && this.below(this.lastRoom, y);
  }

  /** Whether what comes next looks good in this room. */
  private fills(next: readonly Unit[], room: Room): boolean {
    return [1, 2, 3].some((count) => {
      const units = next.slice(0, count);
      if (units.length < count || !belongTogether(units)) return false;
      const [top] = this.frames.solve(units, room, room.skin === 'card');
      return top !== undefined && top.score > 0.45;
    });
  }

  private below(room: Room, y: number): Room | undefined {
    const h = room.y + room.h - y;
    return h < WORTHWHILE ? undefined : { ...room, y, h, toTop: room.skin === 'card' };
  }
  private lastRoom: Room | undefined;

  private put(units: readonly Unit[], solutions: readonly Solution[], room: Room): void {
    const [top] = solutions;
    if (!top) throw new Error('A message fits on no page.');
    const same = ({ arrangement, score }: Solution) =>
      score - (arrangement === this.before ? SAME_AGAIN : 0);
    const own = solutions.reduce((a, b) => (same(b) > same(a) + 1e-9 ? b : a), top);
    const offered = solutions.filter(
      ({ score }) =>
        score === top.score || (score >= top.score - ACCEPTABLE.less && score >= ACCEPTABLE.least),
    );
    const key = { ids: units.map(({ message }) => message.id), part: this.partOf(units[0]) };
    const asked = this.askedFor(key.ids, key.part);
    const chosen = offered.find(({ arrangement }) => arrangement === asked) ?? own;
    // What the gazette picks for the next page does not depend on what a person picked for this.
    this.before = own.arrangement;
    const page = this.newPage(room);
    page.hanging = this.hangingOf(chosen, own.arrangement, offered, room);
    this.append(page, chosen, room.skin);
    if (room.skin === 'card') page.rest = this.emptyBelow(room, chosen.bottom);
  }

  /** What hangs below an article would have to move when the article gets another arrangement. */
  private keepAsIs({ hanging }: Loose): void {
    if (hanging) hanging.options = [hanging.arrangement];
  }

  private addBelow(page: Loose, solution: Solution, room: Room): void {
    this.keepAsIs(page);
    this.append(page, solution, room.skin);
    if (room.skin === 'card') page.rest = this.emptyBelow(room, solution.bottom);
  }

  private emptyBelow(room: Room, bottom: number): Page['rest'] {
    const h = room.y + room.h - bottom;
    return h >= 30 ? { x: room.x, y: bottom, w: room.w, h } : null;
  }

  /** The same messages on the same page, in another arrangement that was offered. */
  rearrange(page: Page, arrangement: Arrangement): Page | undefined {
    const { hanging, cards } = page;
    const [first] = cards;
    if (!first || !hanging?.options.includes(arrangement)) return undefined;
    if (arrangement === hanging.arrangement) return page;
    const room = this.room();
    const byId = new Map(this.context.content.messages.map((message) => [message.id, message]));
    this.tone = first.tone;
    for (const { messageId, part } of [...cards].reverse()) this.parts.set(messageId, part);
    const message = byId.get(first.messageId);
    if (!message) return undefined;
    if (isReading(message) && first.part === 0) {
      const found = this.articleIn(message, room, arrangement === 'large');
      if (!found) return undefined;
      const made = this.newPage(room);
      made.hanging = this.readingOn(arrangement, hanging.automatic, hanging.options, room);
      this.finish(made, found.article, room);
      return { ...made, number: page.number };
    }
    const units = cards.flatMap(({ messageId, part, photos }): Unit[] => {
      const from = byId.get(messageId);
      const own = photos.flatMap(
        ({ mediaId }) => from?.photos.find((photo) => photo.mediaId === mediaId) ?? [],
      );
      return from ? [{ message: from, part, photos: own }] : [];
    });
    const solutions = this.frames.solve(units, room, room.skin === 'card');
    const chosen = solutions.find((solution) => solution.arrangement === arrangement);
    if (!chosen) return undefined;
    const made = this.newPage(room);
    made.hanging = {
      ...this.hangingOf(chosen, hanging.automatic, [], room),
      options: hanging.options,
    };
    this.append(made, chosen, room.skin);
    if (room.skin === 'card') made.rest = this.emptyBelow(room, chosen.bottom);
    return { ...made, number: page.number };
  }

  private partOf(unit: Unit | undefined): number {
    return unit ? (this.parts.get(unit.message.id) ?? 0) : 0;
  }

  private askedFor(ids: readonly string[], part: number): Arrangement | undefined {
    return this.context.content.choices.arrangements.find(
      (choice) =>
        choice.part === part &&
        choice.messageIds.length === ids.length &&
        choice.messageIds.every((id, at) => id === ids[at]),
    )?.arrangement;
  }

  private hangingOf(
    chosen: Pick<Solution, 'arrangement' | 'places'>,
    automatic: Arrangement,
    offered: readonly Pick<Solution, 'arrangement'>[],
    room: Room,
  ): Hanging {
    const { arrangement, places } = chosen;
    const names = new Set(offered.map((option) => option.arrangement));
    return {
      arrangement,
      automatic,
      options: arrangements.filter((name) => names.has(name)),
      ...(room.skin === 'wall' && { wall: this.wallOf(arrangement, places, room) }),
    };
  }

  /** Large photos hang above panelling, whose edge runs behind the lowest frames. */
  private wallOf(
    arrangement: Arrangement,
    places: Solution['places'],
    room: Room,
  ): NonNullable<Hanging['wall']> {
    if (arrangement === 'reading') return { color: 'sky', panel: null };
    if (arrangement !== 'large') {
      // The two pages that lie open next to each other get a different colour.
      return { color: (this.offset + this.pages.length) % 2 === 1 ? 'blue' : 'green', panel: null };
    }
    const lowest = Math.max(...places.map(({ y }) => y));
    const below = Math.max(...places.map(({ y, h, words }) => Math.max(y + h, words.y + words.h)));
    const end = room.y + room.h;
    const single = places.every(({ y }) => y === lowest);
    // Words next to the lowest photo stay below the edge.
    const words = places.flatMap(({ y, hung, words: { y: top } }) =>
      y === lowest && hung.beside ? [top - 6] : [],
    );
    const panel = single ? below + 7 : Math.max(lowest + 3, Math.min(lowest + 16, ...words));
    return { color: 'apricot', panel: end - panel >= 14 ? Math.round(panel * 10) / 10 : null };
  }

  private newPage(room: Room): Loose {
    const page: Loose = {
      kind: this.isFront ? 'front' : 'wall',
      chapter: this.chapter,
      cards: [],
      photos: [],
      entries: [],
      rest: null,
    };
    this.pages.push(page);
    this.chapter = null;
    this.lastRoom = room;
    return page;
  }

  private append(page: Loose, solution: Pick<Solution, 'places'>, skin: Skin): void {
    for (const place of solution.places) {
      const { id } = place.hung.unit.message;
      page.cards.push(this.frames.card(place, skin, this.tone++, this.nextPart(id)));
    }
  }

  private nextPart(id: string): number {
    const part = this.parts.get(id) ?? 0;
    this.parts.set(id, part + 1);
    return part;
  }

  /** A long message: its first sentence large, a photo next to the words, and columns below. */
  private read(message: ContentMessage, next: readonly Unit[]): void {
    const rest = this.open && this.restOf(this.open.y);
    if (rest && this.open) {
      const fits = this.articleIn(message, rest, false);
      if (fits) {
        this.keepAsIs(this.open.page);
        return this.finish(this.open.page, fits.article, rest);
      }
    }
    const room = this.room();
    const [photo] = message.photos;
    const beside = this.articleIn(message, room, false);
    const over = photo && this.articleIn(message, room, true);
    const key = [message.id];
    if (beside) {
      const options: Arrangement[] = over ? ['large', 'reading'] : ['reading'];
      // With few words the photo may as well be large: otherwise half of the page stays empty.
      const left = this.below(room, beside.article.bottom + 11);
      const isFilled = left ? this.fills(next, left) : true;
      const automatic = over && !isFilled ? 'large' : 'reading';
      const asked = this.askedFor(key, 0);
      const arrangement = options.find((option) => option === asked) ?? automatic;
      const page = this.newPage(room);
      page.hanging = this.readingOn(arrangement, automatic, options, room);
      const { article } = (arrangement === 'large' && over) || beside;
      this.finish(page, article, room);
      // All that follows stays where it is, whatever a person picks for this page.
      if (automatic === 'large' || arrangement !== automatic) this.close();
      return;
    }
    this.readOn(message, room);
  }

  private readingOn(
    arrangement: Arrangement,
    automatic: Arrangement,
    options: Arrangement[],
    { skin }: Room,
  ): Hanging {
    const color = arrangement === 'large' ? 'apricot' : 'sky';
    return {
      arrangement,
      automatic,
      options,
      ...(skin === 'wall' && { wall: { color, panel: null } }),
    };
  }

  private finish(page: Loose, { cards, bottom }: Article, room: Room): void {
    for (const card of cards) {
      const part = this.nextPart(card.messageId);
      page.cards.push({ ...card, part, tone: this.tone++ });
    }
    const y = bottom + (room.skin === 'card' ? this.context.template.rowGap : 11);
    this.open = { page, y };
    this.before = 'reading';
    if (room.skin === 'card') page.rest = this.emptyBelow(room, y);
  }

  private measures({ skin, w }: Room) {
    const padding = skin === 'card' ? this.context.template.padding + 1 : 0;
    const inner = w - 2 * padding;
    return { padding, inner, column: (inner - COLUMN_GAP) / 2 };
  }

  /** The whole article in this room, or nothing when it is too long for it. */
  private articleIn(
    message: ContentMessage,
    room: Room,
    photoOnTop: boolean,
  ): { article: Article } | undefined {
    const { padding, inner, column } = this.measures(room);
    const { title, rest } = this.frames.article(message, inner, column);
    const [photo] = message.photos;
    const top = room.y + padding;
    const x = room.x + padding;
    const titleHeight = title.length > 0 ? heightOf(title) + 5 : 0;
    const head = linesAt(title, { x, y: top, w: inner });
    const end = room.y + room.h - padding;
    let y = top + titleHeight;
    const right = x + column + COLUMN_GAP;
    const cardOf = (bottom: number, photos: Card['photos'], lines: Card['lines']) => ({
      article: {
        bottom: bottom + padding,
        cards: [
          {
            x: room.x,
            y: room.y,
            w: room.w,
            h: bottom + padding - room.y,
            messageId: message.id,
            part: 0,
            photos,
            lines,
          },
        ],
      },
    });

    if (photo && photoOnTop) {
      const columns = intoColumns(rest, 2);
      const words = Math.max(...columns.map(heightOf));
      const frame = this.frames.frame(photo, room.skin);
      const height = Math.min(frame.a * inner + frame.b, end - y - words - 6);
      const width = (height - frame.b) / frame.a;
      if (width < inner * 0.55) return undefined;
      const at = { x: x + (inner - width) / 2, y: top, w: width, h: height };
      y = top + height + 6;
      const lines = [
        ...linesAt(title, { x, y, w: inner }),
        ...columns.flatMap((lines, n) =>
          linesAt(lines, { x: n ? right : x, y: y + titleHeight, w: column }),
        ),
      ];
      return cardOf(y + titleHeight + words, [this.frames.photoIn(photo, at, room.skin)], lines);
    }
    // The strings of a frame start a little above it.
    if (photo && room.skin === 'wall' && title.length > 0) y += 3;
    const height = photo ? this.besideHeight(photo, column, room) : 0;
    const words = heightOf(rest);
    if (photo && words <= height * 1.12) {
      const bottom = y + Math.max(height, words);
      if (bottom > end) return undefined;
      const placed = this.photoBeside(photo, { x, y, w: column, h: height }, room.skin);
      const lines = linesAt(rest, { x: right, y: y + Math.max(0, height - words) / 2, w: column });
      return cardOf(bottom, [placed], [...head, ...lines]);
    }
    const flowed = this.flow(rest, end - y, photo ? height + 6 : 0);
    if (!flowed || flowed.left.length > 0) return undefined;
    const photos = photo
      ? [this.photoBeside(photo, { x: right, y, w: column, h: height }, room.skin)]
      : [];
    return cardOf(y + flowed.height, photos, [
      ...head,
      ...linesAt(flowed.columns[0], { x, y, w: column }),
      ...linesAt(flowed.columns[1], { x: right, y: y + (photo ? height + 6 : 0), w: column }),
    ]);
  }

  private besideHeight(photo: ContentMessage['photos'][number], width: number, room: Room) {
    const { a, b } = this.frames.frame(photo, room.skin);
    return Math.min(a * width + b, room.h * 0.58);
  }

  private photoBeside(
    photo: ContentMessage['photos'][number],
    place: { x: number; y: number; w: number; h: number },
    skin: Skin,
  ) {
    const { a, b } = this.frames.frame(photo, skin);
    const w = (place.h - b) / a;
    return this.frames.photoIn(photo, { ...place, x: place.x + (place.w - w) / 2, w }, skin);
  }

  /** Words in two columns, the second one below a photo: as low as they go, or as high as fits. */
  private flow(lines: Line[], most: number, taken: number) {
    const attempt = (height: number) => {
      const [left = []] = fill(lines, 1, height);
      const others = lines.slice(left.length);
      const [right = []] = fill(others, 1, Math.max(0, height - taken));
      return { columns: [left, right] as const, left: others.slice(right.length), height };
    };
    const full = attempt(most);
    if (full.left.length > 0) return full;
    let [low, high] = [Math.max(taken - 6, 0), most];
    for (let turn = 0; turn < 12; turn += 1) {
      const middle = (low + high) / 2;
      if (attempt(middle).left.length > 0) low = middle;
      else high = middle;
    }
    return attempt(high);
  }

  /** An article over more than one page. The photo is on the first one. */
  private readOn(message: ContentMessage, first: Room): void {
    const [photo] = message.photos;
    const { inner, column } = this.measures(first);
    const words = this.frames.article(message, inner, column);
    let { title } = words;
    let lines = words.rest;
    let room = first;
    for (let turn = 0; lines.length > 0 || turn === 0; turn += 1) {
      if (turn > 0) {
        // Lines broken for the white paper of the front are a little narrower than this page.
        room = this.room();
      }
      const own = this.measures(room);
      const x = room.x + own.padding;
      const right = x + own.column + COLUMN_GAP;
      const top = room.y + own.padding;
      let y = top + (title.length > 0 ? heightOf(title) + 5 : 0);
      const shown = turn === 0 ? photo : undefined;
      if (shown && room.skin === 'wall' && title.length > 0) y += 3;
      const height = shown ? this.besideHeight(shown, own.column, room) : 0;
      const most = room.y + room.h - own.padding - y;
      const taken = shown ? height + 6 : 0;
      let flowed = this.flow(lines, most, taken);
      // A few lines on their own on the next page look like a mistake.
      if (flowed.left.length > 0 && flowed.left.length < 4) {
        const fewer = this.flow(lines.slice(0, -4), most, taken);
        flowed = { ...fewer, left: lines.slice(-4) };
      }
      const page = this.newPage(room);
      page.hanging = this.readingOn('reading', 'reading', ['reading'], room);
      const bottom = y + (flowed.left.length > 0 ? most : flowed.height);
      this.finish(
        page,
        {
          bottom: bottom + own.padding,
          cards: [
            {
              x: room.x,
              y: room.y,
              w: room.w,
              h: bottom + own.padding - room.y,
              messageId: message.id,
              part: 0,
              photos: shown
                ? [this.photoBeside(shown, { x: right, y, w: own.column, h: height }, room.skin)]
                : [],
              lines: [
                ...linesAt(title, { x, y: top, w: own.inner }),
                ...linesAt(flowed.columns[0], { x, y, w: own.column }),
                ...linesAt(flowed.columns[1], { x: right, y: y + taken, w: own.column }),
              ],
            },
          ],
        },
        room,
      );
      title = [];
      lines = flowed.left;
    }
  }
}

const isReading = (message: ContentMessage) =>
  lengthOf(message) > (message.photos.length > 0 ? READING.withPhoto : READING.without);

/** Long messages stand alone; what is between them hangs together. */
function piecesOf(messages: readonly ContentMessage[]): Piece[] {
  const pieces: Piece[] = [];
  const add = (...units: Unit[]) => {
    const last = pieces.at(-1);
    if (last && 'units' in last) last.units.push(...units);
    else if (units.length > 0) pieces.push({ units });
  };
  for (const message of messages) {
    const { photos } = message;
    const reading = isReading(message);
    if (reading) pieces.push({ reading: message });
    const left = reading ? photos.slice(1) : photos;
    const groups = inGroups(left);
    if (!reading && groups.length === 0) groups.push([]);
    add(...groups.map((group, at) => ({ message, part: at + (reading ? 1 : 0), photos: group })));
  }
  return pieces;
}

/** 5 photos hang as 3 and 2, never as 4 and 1. */
function inGroups<T>(items: readonly T[]): T[][] {
  const count = Math.ceil(items.length / PHOTOS_TOGETHER);
  const groups: T[][] = [];
  let at = 0;
  for (let left = count; left > 0; left -= 1) {
    const size = Math.ceil((items.length - at) / left);
    groups.push(items.slice(at, at + size));
    at += size;
  }
  return groups;
}

function belongTogether(units: readonly Unit[]): boolean {
  const photos = units.reduce((total, unit) => total + unit.photos.length, 0);
  if (photos === 0) return units.length <= MOST.posters;
  return units.length <= MOST.units && (units.length === 1 || photos <= MOST.photos);
}
