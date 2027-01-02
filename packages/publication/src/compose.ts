import { candlesFor } from '@fgos/design';
import { suggestLayoutByRules } from '@fgos/domain';
import { type Context, draft, type Draft, place, sizeOf, split } from './cards.js';
import type { ContentBirthday, ContentMessage, ContentSnapshot } from './content.js';
import { Frames } from './frames.js';
import { Gallery } from './gallery.js';
import {
  dayLabel,
  labelsFor,
  listLabel,
  monthLabel,
  monthName,
  periodLabel,
  weekdayLabel,
} from './labels.js';
import type { Arrangement, LayoutSnapshot, Page, PlacedBell, PlacedBirthday } from './layout.js';
import type { PrintSpec } from './spec.js';
import { type Template, templateFor } from './template.js';

interface Row {
  drafts: Draft[];
  min: number;
  ideal: number;
  max: number;
}

type Chapter = NonNullable<Page['chapter']>;
type Loose = Omit<Page, 'number'>;

const empty = { chapter: null, cards: [], photos: [], entries: [], rest: null } as const;
const blank = (kind: Page['kind']): Loose => ({
  ...empty,
  kind,
  cards: [],
  photos: [],
  entries: [],
});

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Puts messages on pages from top to bottom, in rows of one, two or three. */
class Stories {
  readonly pages: Loose[] = [];
  private rows: Row[] = [];
  private tone = 0;
  private readonly width: number;

  constructor(
    private readonly context: Context,
    private readonly spec: PrintSpec,
    private chapter: Chapter | null,
    private readonly front: boolean,
  ) {
    this.width = spec.trimWidthMm - 2 * context.template.margin;
  }

  add(messages: readonly ContentMessage[], lead: boolean): void {
    const queue = [...messages];
    const opening = lead ? queue.shift() : undefined;
    if (opening) this.put(draft(this.context, opening, this.width, 'lead'));
    while (queue.length > 0) {
      const row = this.nextRow(queue);
      queue.splice(0, row.drafts.length);
      const [only] = row.drafts;
      if (row.drafts.length === 1 && only) this.put(only);
      else this.append(row);
    }
  }

  /** What comes next starts on a new page. */
  close(): void {
    if (this.rows.length === 0) return;
    const { margin, rowGap, bottom } = this.context.template;
    const gaps = rowGap * (this.rows.length - 1);
    const [min, ideal, max] = (['min', 'ideal', 'max'] as const).map((key) =>
      sum(this.rows.map((row) => row[key])),
    ) as [number, number, number];
    const { darkroomTop } = this.context.template;
    const inDarkroom = darkroomTop !== null && this.isDarkroom(min + gaps, darkroomTop);
    const top = inDarkroom ? darkroomTop : this.top;
    const room = this.spec.trimHeightMm - top - bottom - gaps;
    // The rows grow together: first to how they look best, then on to fill the page.
    const share = (from: number, to: number) =>
      to > from ? Math.min(1, Math.max(0, (room - from) / (to - from))) : 0;
    const [toIdeal, toMax] = [share(min, ideal), share(ideal, max)];
    let y = top;
    const cards = this.rows.flatMap(({ drafts, ...row }) => {
      const h = row.min + toIdeal * (row.ideal - row.min) + toMax * (row.max - row.ideal);
      let x = margin;
      const placed = drafts.map((card) => {
        const result = place(this.context, card, { x, y, h }, this.tone++);
        x += card.width + this.context.template.gutter;
        return result;
      });
      y += h + rowGap;
      return placed;
    });
    const left = this.spec.trimHeightMm - bottom - y;
    this.pages.push({
      ...blank(this.isFront ? 'front' : inDarkroom ? 'darkroom' : 'stories'),
      chapter: this.chapter,
      cards,
      rest: left >= 30 ? { x: margin, y, w: this.width, h: left } : null,
    });
    this.rows = [];
    this.chapter = null;
  }

  /**
   * The first page after the front with a photo on every card, if the cards also fit below the
   * larger title. Which message is on which page stays the same.
   */
  private isDarkroom(needed: number, top: number): boolean {
    const cards = this.rows.flatMap(({ drafts }) => drafts);
    return (
      !this.isFront &&
      this.chapter === null &&
      !this.pages.some(({ kind }) => kind === 'darkroom') &&
      cards.length > 1 &&
      cards.every(({ photos }) => photos.length > 0) &&
      needed <= this.spec.trimHeightMm - top - this.context.template.bottom
    );
  }

  private get isFront(): boolean {
    return this.front && this.pages.length === 0;
  }

  private get top(): number {
    const { frontTop, chapterTop, top } = this.context.template;
    return this.isFront ? frontTop : this.chapter ? chapterTop : top;
  }

  private get room(): number {
    return this.spec.trimHeightMm - this.top - this.context.template.bottom;
  }

  private get left(): number {
    const { rowGap } = this.context.template;
    return this.room - sum(this.rows.map(({ min }) => min + rowGap));
  }

  private nextRow(queue: readonly ContentMessage[]): Row {
    const { gutter } = this.context.template;
    const sizes = queue.slice(0, 3).map(sizeOf);
    // Four small ones look better as two and two than as three and one.
    const three = sizes.length === 3 && sizes.every((size) => size === 1) && queue.length !== 4;
    const two = sizes.length >= 2 && sizes.slice(0, 2).every((size) => size <= 2);
    const count = three ? 3 : two ? 2 : 1;
    const rowWith = (across: number, role: 'third' | 'half' | 'full') => {
      const width = (this.width - gutter * (across - 1)) / across;
      return rowOf(queue.slice(0, across).map((item) => draft(this.context, item, width, role)));
    };
    const row = rowWith(count, count === 3 ? 'third' : count === 2 ? 'half' : 'full');
    // A narrow card cannot go on over the page, and one as wide as the page can.
    return count > 1 && row.min > this.pageRoom ? rowWith(1, 'full') : row;
  }

  private append(row: Row): void {
    if (row.min > this.left + 1e-6) this.close();
    this.rows.push(row);
  }

  /** A card as wide as the page, cut into parts when it is higher than a whole page. */
  private put(card: Draft): void {
    let rest = card;
    while (rest.min > this.left + 1e-6) {
      const started = this.rows.length > 0;
      // Most of a page is left, or the message needs more than one page anyway.
      const cut = !started || this.left >= this.pageRoom / 2 || rest.min > this.pageRoom;
      const parts = cut ? split(this.context, rest, this.left, !started) : undefined;
      if (parts) {
        this.rows.push(rowOf([parts[0]]));
        rest = parts[1];
      } else if (!started) {
        throw new Error('A message fits on no page.');
      }
      this.close();
    }
    this.rows.push(rowOf([rest]));
  }

  private get pageRoom(): number {
    const { top, bottom } = this.context.template;
    return this.spec.trimHeightMm - top - bottom;
  }
}

const rowOf = (drafts: Draft[]): Row => {
  const min = Math.max(...drafts.map((card) => card.min));
  const ideal = Math.max(min, ...drafts.map((card) => card.ideal));
  return { drafts, min, ideal, max: Math.max(ideal, ...drafts.map((card) => card.max)) };
};

/** The message that opens the front page: what was chosen, or else the first with a photo. */
function openingOf({ messages, choices }: ContentSnapshot): string | undefined {
  return (
    choices.headline?.messageId ??
    (messages.find(({ photos }) => photos.length > 0) ?? messages[0])?.id
  );
}

/** What a page is filled with depends on whether the design shows photos whole. */
function fillerOf(
  context: Context,
  spec: PrintSpec,
  chapter: Chapter | null,
  front: boolean,
  offset = 0,
) {
  if (!context.template.wall) return new Stories(context, spec, chapter, front);
  return new Gallery(context, spec, chapter, front, offset);
}

function gazettePages(context: Context, spec: PrintSpec): Loose[] {
  const { messages, choices } = context.content;
  const stories = fillerOf(context, spec, null, true);
  const byId = new Map(messages.map((message) => [message.id, message]));
  const chosen = choices.pages?.map((ids) => ids.flatMap((id) => byId.get(id) ?? []));
  const groups = chosen && chosen.flat().length === messages.length ? chosen : [messages];
  const opening = openingOf(context.content);
  groups.forEach((group, at) => {
    const first = at === 0 ? group.find(({ id }) => id === opening) : undefined;
    stories.add(first ? [first, ...group.filter((item) => item !== first)] : group, at === 0);
    if (chosen) stories.close();
  });
  stories.close();
  return stories.pages;
}

function chaptersOf({ messages, grouping, locale }: ContentSnapshot) {
  const { topics } = labelsFor(locale);
  const groups = new Map<string, { title: string; messages: ContentMessage[] }>();
  for (const message of messages) {
    const key = grouping === 'month' ? message.date.slice(0, 7) : message.messageType;
    const title =
      grouping === 'month' ? monthLabel(message.date, locale) : topics[message.messageType];
    const group = groups.get(key) ?? { title, messages: [] };
    group.messages.push(message);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Words that stand in the chapter itself, so a contents page never claims anything new. */
function quoteFrom(messages: readonly ContentMessage[]): string | null {
  const proposals = suggestLayoutByRules(
    messages.map(({ id, text, photos }) => ({
      id,
      text,
      photos: photos.map(({ mediaId, width, height }) => ({ id: mediaId, width, height })),
    })),
  );
  const headline = proposals.find((proposal) => proposal.kind === 'headline');
  return headline?.kind === 'headline' ? headline.text : null;
}

function yearbookPages(context: Context, spec: PrintSpec): Loose[] {
  const { entriesPerPage, coverPhotos } = context.template;
  const chapters = chaptersOf(context.content);
  const contentsCount = Math.ceil(chapters.length / entriesPerPage);
  const pages: Loose[] = [];
  const entries: Page['entries'] = [];
  for (const { title, messages } of chapters) {
    const headline = quoteFrom(messages);
    const offset = 1 + contentsCount + pages.length;
    entries.push({ title, headline, page: offset + 1 });
    const stories = fillerOf(context, spec, { title, headline }, false, offset);
    stories.add(messages, false);
    stories.close();
    pages.push(...stories.pages);
  }

  const cover = blank('cover');
  const inChapters = chapters.map(({ messages }) => messages.flatMap(({ photos }) => photos));
  const openings = inChapters.flatMap(([first]) => first ?? []);
  // One of every chapter, unless there are too few chapters to fill the cover.
  const candidates = openings.length < coverPhotos.length ? inChapters.flat() : openings;
  const step = Math.max(1, candidates.length / coverPhotos.length);
  cover.photos = coverPhotos.flatMap((frame, at) => {
    const photo = candidates[Math.floor(at * step)];
    if (!photo) return [];
    if (context.template.wall) return [new Frames(context).photoIn(photo, frame, 'card')];
    return [{ ...frame, mediaId: photo.mediaId, focusX: 0.5, focusY: 0.4 }];
  });
  const contents = Array.from({ length: contentsCount }, (_, at) => ({
    ...blank('contents'),
    entries: entries.slice(at * entriesPerPage, (at + 1) * entriesPerPage),
  }));
  return [cover, ...contents, ...pages];
}

/** One page of an edition in another arrangement, or nothing when the page does not offer it. */
export function rearrangePage(
  layout: LayoutSnapshot,
  content: ContentSnapshot,
  number: number,
  arrangement: Arrangement,
): Page | undefined {
  const page = layout.pages[number - 1];
  const { name, version } = layout.template;
  const template = templateFor(content.publicationType, name, version);
  if (!page?.hanging || !template.wall) return undefined;
  const front = page.kind === 'front';
  const context = { template, content };
  const gallery = new Gallery(context, layout.spec, page.chapter, front, number - 1);
  return gallery.rearrange(page, arrangement);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The cake on the first page is for who comes next: a gazette is read after its period. */
function birthdayPages({ template, content }: Context): Loose[] {
  const { birthdays, periodEnd, recipientName, locale } = content;
  if (!template.birthdays || birthdays.length === 0) return [];
  const labels = labelsFor(locale).birthdays;
  const placed = ({ name, date, age }: ContentBirthday): PlacedBirthday => ({
    title: labels.turns(name, age, date <= periodEnd),
    when: `${weekdayLabel(date, locale)}${sameName(name, recipientName) ? `. ${labels.you}` : ''}`,
    candles: candlesFor(age),
  });
  const next = Math.max(
    0,
    birthdays.findIndex(({ date }) => date > periodEnd),
  );
  const first = birthdays.slice(next, next + 1).map(placed)[0] ?? null;
  const others = birthdays.filter((_, at) => at !== next).map(placed);
  const pages: Loose[] = [
    {
      ...blank('birthdays'),
      birthdays: { first, others: others.splice(0, template.birthdays.first - 1) },
    },
  ];
  while (others.length > 0) {
    pages.push({
      ...blank('birthdays'),
      birthdays: { first: null, others: others.splice(0, template.birthdays.next) },
    });
  }
  return pages;
}

function birthdayWords({ birthdays, familyName, locale }: ContentSnapshot) {
  const labels = labelsFor(locale).birthdays;
  const months = [...new Set(birthdays.map(({ date }) => date.slice(0, 7)))];
  const named = months.length > 2 ? [] : months.map((month) => monthName(`${month}-01`, locale));
  return { title: labels.title(named), from: labels.from(birthdays.length, familyName) };
}

/** The next birthdays and the day on which the next gazette closes, in the order of the calendar. */
function belfryPages({ template, content }: Context): Loose[] {
  const { birthdays, nextClosing, periodEnd, locale } = content;
  if (!template.bells) return [];
  const labels = labelsFor(locale);
  const coming = birthdays
    .filter(({ date }) => date > periodEnd)
    // The day to close always has a bell: that is the one to do something for.
    .slice(0, template.bells - (nextClosing ? 1 : 0))
    .map(({ name, date, age }) => ({ date, title: labels.birthdays.turns(name, age, false) }));
  const all = nextClosing
    ? [...coming, { date: nextClosing, title: labels.belfry.closes }]
    : coming;
  if (all.length === 0) return [];
  const bells = all
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, title }): PlacedBell => ({ when: dayLabel(date, locale), title }));
  return [{ ...blank('belfry'), bells }];
}

/** Names in the order in which they wrote, as many as fit on the last page. */
const NAMES = { max: 12, letters: 95 };

function writersOf({ messages, locale }: ContentSnapshot): string {
  const names = [...new Set(messages.map(({ authorName }) => authorName.trim()))];
  const { others } = labelsFor(locale).colophon;
  const list = (count: number) =>
    listLabel(
      count < names.length
        ? [...names.slice(0, count), others(names.length - count)]
        : names.slice(0, count),
      locale,
    );
  let count = Math.min(names.length, NAMES.max);
  while (count > 1 && list(count).length > NAMES.letters) count -= 1;
  return list(count);
}

/** Only says what we know: a way to reach us that is still missing is never printed as a gap. */
function colophonWords(content: ContentSnapshot): LayoutSnapshot['words']['colophon'] {
  const { publisher, recipientName, locale } = content;
  const labels = labelsFor(locale).colophon;
  const { phone = null, email = null } = publisher ?? {};
  const reach = [
    ...(email ? [labels.mail(email, phone !== null)] : []),
    ...(publisher ? [labels.write(phone !== null || email !== null)] : [labels.ask]),
  ];
  return {
    title: labels.title,
    mat: labels.mat,
    contact: { title: labels.ring, phone, text: reach.join(' ') },
    publisher: publisher && {
      label: labels.publisher,
      name: publisher.name,
      address: publisher.address,
    },
    makers: {
      title: labels.makers,
      rows: [
        { label: labels.writtenBy, text: writersOf(content) },
        { label: labels.madeFor, text: recipientName },
      ],
    },
    privacy: labels.privacy,
  };
}

/** The same content, template and print specification always give the same pages. */
export function composeLayout(
  content: ContentSnapshot,
  spec: PrintSpec,
  template: Template = templateFor(content.publicationType),
): LayoutSnapshot {
  const context = { template, content };
  const pages =
    content.publicationType === 'yearbook'
      ? yearbookPages(context, spec)
      : [...gazettePages(context, spec), ...birthdayPages(context), ...belfryPages(context)];
  // The colophon is the back of the gazette, so pages to write on come before it.
  const last = template.colophon ? [blank('colophon')] : [];
  while ((pages.length + last.length) % spec.pageMultiple !== 0) pages.push(blank('notes'));
  pages.push(...last);
  const { locale, familyName, recipientName, title, periodStart, periodEnd } = content;
  const labels = labelsFor(locale);
  return {
    schema: 1,
    template: { name: template.name, version: template.version },
    spec: { ...spec },
    locale,
    words: {
      title: title ?? labels.for(recipientName),
      period: periodLabel(periodStart, periodEnd, locale),
      from: labels.from(familyName),
      contents: labels.contents,
      notes: labels.notes,
      ...(pages.some(({ kind }) => kind === 'darkroom') && {
        darkroom: { title: labels.darkroom.title, from: labels.darkroom.from(familyName) },
      }),
      ...(pages.some(({ kind }) => kind === 'birthdays') && { birthdays: birthdayWords(content) }),
      ...(pages.some(({ kind }) => kind === 'belfry') && {
        belfry: {
          title: labels.belfry.title,
          question: labels.belfry.question,
          text: labels.belfry.text,
        },
      }),
      ...(template.colophon && { colophon: colophonWords(content) }),
    },
    pages: pages.map((page, at) => ({ ...page, number: at + 1 })),
  };
}
