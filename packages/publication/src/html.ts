import {
  awningHeight,
  awningSvg,
  bakeryColors,
  belfryAspectRatio,
  belfryFloor,
  belfrySvg,
  bricksSvg,
  cakeAspectRatio,
  cakeIcings,
  cakeSvg,
  curtainsAspectRatio,
  curtainsSvg,
  darkroomColors,
  doorAspectRatio,
  doorColors,
  doorMatMiddle,
  doorSvg,
  dryingLineSvg,
  frameColors,
  houseAspectRatio,
  houseSvgs,
  kioskAspectRatio,
  kioskSvg,
  pegAspectRatio,
  pegSvg,
  stringAspectRatio,
  stringSvg,
  wallColors,
  wallpapers,
  wallpaperSvg,
} from '@fgos/design';
import type { ContentSnapshot } from './content.js';
import type {
  Card,
  LayoutSnapshot,
  Page,
  PlacedBirthday,
  PlacedLine,
  PlacedPhoto,
  Rect,
} from './layout.js';
import { pageSizeWithBleed } from './spec.js';
import { coverKiosk, type Template, templateFor } from './template.js';
import { box, escape, families, fontLinks, inFace, picture, shape, words } from './markup.js';
import { type Face, fitSize, measure, points, typeset, wrap } from './text.js';

export const INK = '#17355F';
export const WHITE = '#FFFFFF';
export const CREAM = '#FFF4DF';
export const RED = '#C4262A';
export const GREEN = '#2F7D6B';
const YELLOW = '#F2B544';
const APRICOT = '#F7B38D';
const DAWN = '#FBD08F';
const LAMP = '#FFD36B';
/** Of a message without a photo, which hangs there as a poster. */
const POSTERS = ['#FFD36B', '#BFD9E8', '#F9C9B0', '#FFFFFF', '#F6C6CD'] as const;
/** Of the chapters, on the contents page and above the chapter itself. */
const CHAPTERS = [RED, GREEN, INK, YELLOW] as const;
/** Of the night sky above the kiosk on the front page, and of the awning below it. */
export const FRONT_BAND = 50;
export const AWNING_TOP = 47;
const PEG = { w: 9 * pegAspectRatio, h: 9 };
/** In degrees, for the narrow cards of the darkroom. */
const TILTS = [-0.7, 0.6, -0.4, 0.7] as const;
const RAIL = { above: 2.6, h: 2.1 };
/** The papers on the contents page, three across. */
const RACK = { top: 39, h: 33, gap: 4.8 };
/** The counter with the other birthdays, two across. */
const COUNTER = { row: 25, padding: 8, edge: 4 };
/** Of one stripe of the wallpaper, and of the board at the bottom of the wall. */
export const STRIPE = 5.8;
export const SKIRTING = { h: 16.5, edge: 2.6 };
/** The tower next to the words, and the card to write on below it. */
const BELFRY = {
  x: 10.6,
  y: 8,
  w: 73.6,
  storey: 170,
  words: 98,
  roofs: 190,
  card: { y: 228, h: 52 },
};
const STRING = { w: 4.2 * stringAspectRatio, h: 4.2 };
const rackBottom = (papers: number) => RACK.top + Math.ceil(papers / 3) * (RACK.h + RACK.gap);

const SUN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="${LAMP}"/></svg>`;

export interface HtmlOptions {
  /** Draws what is cut off again around each page. */
  bleed: boolean;
  /** Photos that are not in the storage; an empty frame takes their place. */
  missing: ReadonlySet<string>;
}

const onDark: ReadonlySet<Page['kind']> = new Set([
  'front',
  'darkroom',
  'birthdays',
  'belfry',
  'wall',
]);

/** What a card is made of when it hangs on a page of the kiosk, or a poster on the wall. */
export const paperOf = ({ photos, tone }: Card, mixed = true): string => {
  if (photos.length === 0) return POSTERS[tone % POSTERS.length] ?? WHITE;
  return mixed && tone % 2 === 1 ? CREAM : WHITE;
};

const oneLine = (text: string, locale: string) => typeset(text, locale).join(' ');

/** All photos of a page, in a fixed order: the index is part of the address of the photo. */
export const photosOn = ({ photos, cards }: Page): PlacedPhoto[] => [
  ...photos,
  ...cards.flatMap((card) => card.photos),
];
export const photoPath = (page: number, index: number) => `photos/${page}/${index}.jpg`;

/** Lines of one paragraph style stay together, so a reader or a search finds whole sentences. */
function textOf(lines: readonly PlacedLine[], styles: Template['styles']): string {
  const groups: PlacedLine[][] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (last?.[0]?.style === line.style && last[0].lang === line.lang) last.push(line);
    else groups.push([line]);
  }
  return groups
    .map((group) => {
      const lang = group[0]?.lang;
      const spans = group.map(
        ({ x, y, w, style, text }) =>
          `<span class="line ${style}" style="left:${x}mm;top:${y}mm;width:${w}mm">${inFace(text, styles[style].face)}</span>`,
      );
      return `<p${lang ? ` lang="${escape(lang)}"` : ''}>${spans.join(' ')}</p>`;
    })
    .join('');
}

/** One peg for a narrow card, two for a wide one. They end above the first line of the card. */
const pegs = ({ x, y, w }: Rect) =>
  (w > 100 ? [0.15, 0.85] : [0.5])
    .map((at) => picture({ x: x + w * at - PEG.w / 2, y: y - 5.9, ...PEG }, pegSvg))
    .join('');

/** A quote in large letters, on two lines at most. */
function twoLines(text: string, width: number, size = 14.5): string[] {
  const lines = wrap(text, 'display', points(size), width);
  const [first, second] = lines;
  if (!first || !second || lines.length === 2) return lines;
  const shorter = second.split(' ');
  const room = (words: string[]) =>
    fitSize(`${words.join(' ')}…`, 'display', size, width / points(1));
  while (shorter.length > 1 && room(shorter) < size) shorter.pop();
  return [first, `${shorter.join(' ')}…`];
}

class Drawing {
  private readonly publicationType: ContentSnapshot['publicationType'];
  private readonly authors: ReadonlyMap<string, string>;
  private readonly template: Template;

  constructor(
    private readonly layout: LayoutSnapshot,
    content: ContentSnapshot,
    private readonly options: HtmlOptions,
  ) {
    const { name, version } = layout.template;
    this.publicationType = content.publicationType;
    this.template = templateFor(content.publicationType, name, version);
    this.authors = new Map(
      content.messages.flatMap(({ authorName, photos }) =>
        photos.map(({ mediaId }) => [mediaId, authorName] as const),
      ),
    );
  }

  document(): string {
    const { spec, locale, words: text, pages } = this.layout;
    const bleed = this.options.bleed ? spec.bleedMm : 0;
    const sheet = pageSizeWithBleed({ ...spec, bleedMm: bleed });
    // On a screen in whole pixels, or the picture of a page has a line of the next one in it.
    const even = (mm: number) => 2 * Math.ceil((mm / 25.4) * 48);
    const styles = Object.entries(this.template.styles).map(
      ([name, { face, size, leading }]) =>
        `.${name}{${families[face]};font-size:${size}pt;line-height:${leading}pt}`,
    );
    return `<!doctype html><html lang="${escape(locale)}"><head><meta charset="utf-8">
<title>${escape(text.title)}</title>
${fontLinks}
<style>
@page{size:${sheet.widthMm}mm ${sheet.heightMm}mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0;font-synthesis:none}
body{color:${INK};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{position:relative;overflow:hidden;break-after:page;width:${sheet.widthMm}mm;height:${sheet.heightMm}mm}
.sheet:last-child{break-after:auto}
@media screen{.sheet{width:${even(sheet.widthMm)}px;height:${even(sheet.heightMm)}px}}
.page{position:absolute;left:${bleed}mm;top:${bleed}mm;width:${spec.trimWidthMm}mm;height:${spec.trimHeightMm}mm}
.line,.card,.photo,.shape{position:absolute}
.tilted{position:absolute;inset:0}
.line{white-space:pre}
b{${families.strong}}
.photo{display:block;object-fit:cover}
.missing{background:#D9DEE6}
.drawing svg{display:block;width:100%;height:100%}
${Object.entries(families)
  .map(([name, rule]) => `.${name}{${rule}}`)
  .join('')}
${styles.join('')}
</style></head><body>${pages.map((page) => this.sheet(page)).join('')}</body></html>`;
  }

  private sheet(page: Page): string {
    const cards = page.cards.map((card) => this.card(page, card)).join('');
    return (
      `<section class="sheet" data-page="${page.number}" style="background:${this.ground(page)}">` +
      `<div class="page">${this.wall(page)}${this.head(page)}${this.rails(page)}${cards}${this.rest(page)}${this.foot(page)}</div></section>`
    );
  }

  private get isGazette(): boolean {
    return this.publicationType !== 'yearbook';
  }

  /** The wall behind the frames: paper with stripes, panelling on some pages, and a skirting. */
  private wall({ hanging }: Page): string {
    const wall = hanging?.wall;
    if (!wall) return '';
    const { trimWidthMm, trimHeightMm, bleedMm } = this.layout.spec;
    const pairs = Math.ceil((trimWidthMm + 2 * bleedMm) / (2 * STRIPE));
    const floor = trimHeightMm - SKIRTING.h;
    const paper = {
      x: (trimWidthMm - pairs * 2 * STRIPE) / 2,
      y: -bleedMm,
      w: pairs * 2 * STRIPE,
      h: floor + bleedMm,
    };
    return (
      picture(paper, wallpaperSvg(wall.color, pairs)) +
      (wall.panel === null
        ? ''
        : this.band(wall.panel, floor - wall.panel, wallColors.panel) +
          this.band(wall.panel, 3.4, wallColors.edge)) +
      this.band(floor - SKIRTING.edge, SKIRTING.edge, wallColors.edge) +
      this.band(floor, SKIRTING.h + bleedMm, wallColors.skirting)
    );
  }

  private ground({ kind, number, hanging }: Page): string {
    if (hanging?.wall) return wallpapers[hanging.wall.color].dark;
    if (kind === 'front') return GREEN;
    if (kind === 'darkroom') return darkroomColors.wall;
    if (kind === 'birthdays') return DAWN;
    if (kind === 'belfry') return APRICOT;
    if (kind === 'colophon') return doorColors.wall;
    if (kind === 'cover') return APRICOT;
    return this.isGazette && number % 2 === 1 ? APRICOT : CREAM;
  }

  /** The colour of the chapter that a page belongs to. */
  private chapterColor(page: Page): string {
    const { pages } = this.layout;
    const before = pages.filter(({ chapter, number }) => chapter && number <= page.number).length;
    return CHAPTERS[Math.max(0, before - 1) % CHAPTERS.length] ?? RED;
  }

  /** A band over the full width, that runs on into the bleed. */
  private band(y: number, h: number, color: string): string {
    const { bleedMm, trimWidthMm } = this.layout.spec;
    return shape({ x: -bleedMm, y, w: trimWidthMm + 2 * bleedMm, h }, color);
  }

  private awning(y: number, stripes: number, color: string): string {
    const { trimWidthMm } = this.layout.spec;
    const stripe = trimWidthMm / stripes;
    const width = trimWidthMm + 4 * stripe;
    // Two more stripes on each side for the bleed. The sheet cuts off what is too much.
    return picture(
      { x: -2 * stripe, y, w: width, h: awningHeight(width, stripes + 4) },
      awningSvg(stripes + 4, color),
    );
  }

  private head(page: Page): string {
    const { spec, words: text, locale } = this.layout;
    const { margin } = this.template;
    const row = { x: margin, w: spec.trimWidthMm - 2 * margin };
    const title = oneLine(text.title, locale);
    const from = oneLine(text.from, locale);
    const edge = -spec.bleedMm;
    switch (page.kind) {
      case 'front': {
        const half = { y: 8, w: row.w / 2 - 2 };
        return (
          `${this.band(edge, FRONT_BAND - edge, INK)}<div style="color:${WHITE}">` +
          words('p', text.period, { ...half, x: margin }, 'strong', 13) +
          words('p', from, { ...half, x: margin + row.w / 2 + 2 }, 'strong', 13, 'right') +
          `${words('h1', title, { ...row, y: 18 }, 'display', 56, 'center')}</div>` +
          this.awning(AWNING_TOP, 10, RED)
        );
      }
      case 'cover': {
        const made = from.charAt(0).toLowerCase() + from.slice(1);
        return (
          words('h1', title, { ...row, y: 12 }, 'display', 58) +
          words('p', `${text.period}, ${made}`, { ...row, y: 37 }, 'strong', 15) +
          this.band(spec.trimHeightMm - 24, 24 + spec.bleedMm, CREAM) +
          picture(coverKiosk, kioskSvg()) +
          page.photos.map((photo, index) => this.photo(page, photo, index)).join('')
        );
      }
      case 'contents':
        return this.contents(page, row);
      case 'notes':
        return (
          this.awning(edge, 14, this.isGazette ? GREEN : RED) +
          words('h2', text.notes, { ...row, y: 27 }, 'display', 34)
        );
      case 'darkroom':
        return (
          `<div style="color:${WHITE}">` +
          words('h2', text.darkroom?.title ?? '', { ...row, y: 11 }, 'display', 46) +
          `${words('p', oneLine(text.darkroom?.from ?? '', locale), { ...row, y: 31 }, 'strong', 14)}</div>`
        );
      case 'birthdays':
        return (
          this.awning(edge, 10, RED) +
          words('h2', text.birthdays?.title ?? '', { ...row, y: 25 }, 'display', 50) +
          words('p', oneLine(text.birthdays?.from ?? '', locale), { ...row, y: 46 }, 'strong', 15) +
          this.birthdays(page, row)
        );
      case 'belfry':
        return this.belfry(page, row);
      case 'colophon':
        return this.colophon(row);
      case 'wall': {
        if (!page.chapter) return '';
        const { title: name, headline } = page.chapter;
        const color = wallpapers[page.hanging?.wall?.color ?? 'sky'].words;
        return (
          `<div style="color:${color}">${words('h2', name, { ...row, y: 13 }, 'display', 42)}` +
          `${headline ? words('p', oneLine(headline, locale), { ...row, y: 32 }, 'strong', 14) : ''}</div>`
        );
      }
      case 'stories': {
        const odd = page.number % 2 === 1;
        if (!page.chapter) {
          const color = this.isGazette ? (odd ? RED : GREEN) : this.chapterColor(page);
          return this.awning(edge, 14, color);
        }
        const { title: name, headline } = page.chapter;
        return (
          this.awning(edge, 14, this.chapterColor(page)) +
          words('h2', name, { ...row, y: 21 }, 'display', 42) +
          (headline ? words('p', oneLine(headline, locale), { ...row, y: 40 }, 'strong', 14) : '')
        );
      }
    }
  }

  /** A large cake for who comes next. The others stand on the counter, which grows with them. */
  private birthdays({ birthdays }: Page, row: { x: number; w: number }): string {
    if (!birthdays) return '';
    const { first, others } = birthdays;
    const { trimHeightMm, bleedMm } = this.layout.spec;
    const { bottom, gutter } = this.template;
    const rows = Math.ceil(others.length / 2);
    const top = first ? trimHeightMm - bottom - COUNTER.padding - rows * COUNTER.row : 58;
    const counter =
      this.band(top, trimHeightMm + bleedMm - top, bakeryColors.counter) +
      this.band(top, COUNTER.edge, bakeryColors.crust);
    const w = (row.w - gutter) / 2;
    const small = { h: 19, w: 19 * cakeAspectRatio };
    const beside = w - small.w - 4;
    const line = (x: number, y: number, at: number, item: PlacedBirthday) => {
      // A long name takes two lines, or nobody can read it.
      const long = measure(item.title, 'display', points(14)) > beside;
      const lines = long ? twoLines(item.title, beside, 13) : [item.title];
      const place = { x: x + small.w + 4, w: beside };
      return (
        picture(
          { x, y, ...small },
          cakeSvg(item.candles, cakeIcings[(at + 1) % cakeIcings.length]),
        ) +
        lines
          .map((part, n) =>
            words(
              'p',
              part,
              { ...place, y: y + (long ? 1 : 3) + n * 5.4 },
              'display',
              long ? 13 : 18,
            ),
          )
          .join('') +
        words('p', item.when, { ...place, y: y + (long ? 12.4 : 11) }, 'strong', 12.5)
      );
    };
    const shelf = others
      .map((item, at) =>
        line(
          row.x + (at % 2) * (w + gutter),
          top + COUNTER.edge + 4 + Math.floor(at / 2) * COUNTER.row,
          at,
          item,
        ),
      )
      .join('');
    const below = `${counter}<div style="color:${WHITE}">${shelf}</div>`;
    if (!first) return below;
    // The cake stands on the counter, and its words between the cake and the title.
    const from = 62;
    const h = Math.min(top - from - 34, 160);
    const cake = { w: h * cakeAspectRatio, h };
    const start = from + (top - from - 34 - h) / 2;
    return (
      below +
      words('p', first.title, { ...row, y: start }, 'display', 44, 'center') +
      words('p', first.when, { ...row, y: start + 19 }, 'strong', 18, 'center') +
      picture({ x: row.x + (row.w - cake.w) / 2, y: top - h, ...cake }, cakeSvg(first.candles))
    );
  }

  /** A bell for everything that is coming, and a card for who wants to tell something back. */
  private belfry({ bells = [] }: Page, row: { x: number; w: number }): string {
    const { words: text, locale, spec } = this.layout;
    const { belfry } = text;
    const floors = this.template.bells;
    if (!belfry || !floors) return '';
    const { x, y, w, storey, words: left, roofs, card } = BELFRY;
    const h = w / belfryAspectRatio(floors, storey);
    const beside = { x: left, w: row.x + row.w - left };
    const house = { w: 22.5, h: 22.5 / houseAspectRatio };
    const step = 20.6;
    const count = Math.ceil((spec.trimWidthMm + 2 * spec.bleedMm) / step) + 1;
    const title = wrap(oneLine(belfry.title, locale), 'display', points(46), beside.w);
    const coming = bells.map((bell, at) => {
      const top = y + belfryFloor(at, floors, storey) * h + 7;
      const name = oneLine(bell.title, locale);
      const isLong = measure(name, 'display', points(27)) > beside.w * 0.985;
      const wrapped = wrap(name, 'display', points(21), beside.w);
      const cut = wrapped.length > 3 ? twoLines(name, beside.w, 21) : wrapped;
      const lines = isLong ? cut : [name];
      return (
        words('p', bell.when, { ...beside, y: top }, 'strong', 16) +
        lines
          .map((line, n) =>
            words('p', line, { ...beside, y: top + 8 + n * 8.4 }, 'display', isLong ? 21 : 27),
          )
          .join('')
      );
    });
    const inner = { x: row.x + 8, w: row.w - 16 };
    const answer = wrap(oneLine(belfry.text, locale), 'body', points(13.5), inner.w).slice(0, 2);
    return (
      picture({ x: 172, y: 83, w: 27, h: 27 }, SUN) +
      picture({ x, y, w, h }, belfrySvg(floors, storey, bells.length)) +
      title
        .slice(0, 2)
        .map((line, at) => words('h2', line, { ...beside, y: 15 + at * 17.5 }, 'display', 46))
        .join('') +
      coming.join('') +
      this.band(roofs + 30, spec.trimHeightMm + spec.bleedMm - roofs - 30, INK) +
      Array.from({ length: count }, (_, at) =>
        picture(
          { x: at * step - spec.bleedMm - 6, y: roofs + (at % 3) * 2.6, ...house },
          houseSvgs[(at * 5 + 1) % houseSvgs.length] ?? '',
        ),
      ).join('') +
      shape({ ...row, ...card }, CREAM) +
      words('h2', belfry.question, { ...inner, y: card.y + 5 }, 'display', 23) +
      answer
        .map((line, at) => words('p', line, { ...inner, y: card.y + 16.5 + at * 6 }, 'body', 13.5))
        .join('') +
      [37, 47.5].map((down) => shape({ ...inner, y: card.y + down, h: 0.35 }, INK)).join('')
    );
  }

  /** Our front door: how to reach us, who made the gazette, and the curtains closed. */
  private colophon(row: { x: number; w: number }): string {
    const { words: text, locale, spec } = this.layout;
    const { colophon } = text;
    if (!colophon) return '';
    const { title, mat, contact, publisher, makers, privacy } = colophon;
    const right = { x: 110, w: row.x + row.w - 110 };
    const bricks = { w: 127, h: (127 * 352) / 480 };
    const door = { x: row.x, y: 56, w: 88, h: 88 / doorAspectRatio };
    const floor = 202;
    const lines = (
      value: string,
      place: { x: number; y: number; w: number },
      face: Face,
      size: number,
      max: number,
    ) => {
      const all = wrap(oneLine(value, locale), face, points(size), place.w);
      const shown = all.slice(0, max);
      if (all.length > max) shown.push(`${shown.pop()}…`);
      const leading = points(size) * 1.36;
      return {
        html: shown
          .map((line, at) => words('p', line, { ...place, y: place.y + at * leading }, face, size))
          .join(''),
        end: place.y + shown.length * leading,
      };
    };

    const wall =
      [0, 1, 2]
        .flatMap((down) => [0, 1].map((across) => ({ down, across })))
        .map(({ down, across }) =>
          picture(
            {
              x: across * bricks.w - spec.bleedMm,
              y: down * bricks.h - spec.bleedMm,
              ...bricks,
            },
            bricksSvg,
          ),
        )
        .join('') +
      `<div style="color:${WHITE}">${wrap(oneLine(title, locale), 'display', points(42), row.w)
        .map((line, at) => words('h2', line, { ...row, y: 12 + at * 17 }, 'display', 42))
        .join('')}</div>` +
      picture(door, doorSvg) +
      `<div style="color:${doorColors.cream}">${words('p', mat, { ...door, y: door.y + door.h * doorMatMiddle - 3.2 }, 'display', 15, 'center')}</div>` +
      picture(
        { x: right.x - 1.5, y: 56, w: right.w + 3, h: (right.w + 3) / curtainsAspectRatio(680) },
        curtainsSvg(680),
      );

    const card = { ...right, y: 108 };
    const inner = { x: card.x + 7, w: card.w - 14 };
    let below = card.y + 20;
    let onCard = words('h2', contact.title, { ...inner, y: card.y + 7 }, 'display', 24);
    if (contact.phone) {
      onCard += words('p', contact.phone, { ...inner, y: below }, 'strong', 22);
      below += 12;
    }
    const reach = lines(contact.text, { ...inner, y: below }, 'body', publisher ? 14 : 18, 4);
    let end = reach.end;
    onCard += reach.html;
    if (publisher) {
      const y = reach.end + 5;
      const name = `${publisher.name}, ${publisher.address}`;
      const by = lines(name, { ...inner, y: y + 5.6 }, 'body', 12, 3);
      onCard += words('p', publisher.label, { ...inner, y }, 'strong', 12) + by.html;
      end = by.end;
    }

    const left = { x: row.x, w: 98 };
    const beside = { x: left.x + left.w + 10, w: row.w - left.w - 10 };
    let y = floor + 21;
    const rows = makers.rows.map((maker, at) => {
      const line = shape({ ...left, y, h: 0.5 }, '#DFC79A');
      const label = words('p', maker.label, { ...left, y: y + 3, w: 36 }, 'strong', 13);
      const value = lines(
        maker.text,
        { x: left.x + 38, y: y + 3, w: left.w - 38 },
        'body',
        13,
        at === 0 ? 5 : 3,
      );
      y = value.end + 3;
      return line + label + value.html;
    });
    return (
      wall +
      `<div class="shape" style="${box({ ...card, h: end + 7 - card.y })};background:${LAMP};border-radius:3.5mm"></div>` +
      onCard +
      this.band(floor, spec.trimHeightMm + spec.bleedMm - floor, doorColors.cream) +
      words('h2', makers.title, { ...left, y: floor + 9 }, 'display', 20) +
      rows.join('') +
      words('h2', privacy.title, { ...beside, y: floor + 9 }, 'display', 20) +
      lines(privacy.text, { ...beside, y: floor + 21 }, 'body', 14, 7).html
    );
  }

  /** The papers in the rack: every chapter with words quoted from it. */
  private contents(page: Page, row: { x: number; w: number }): string {
    const { words: text, locale, pages } = this.layout;
    const { top, gap, h } = RACK;
    const w = (row.w - 2 * gap) / 3;
    return (
      words('h2', text.contents, { ...row, y: 13 }, 'display', 42) +
      page.entries
        .map(({ title, headline, page: number }, at) => {
          const [x, y] = [row.x + (at % 3) * (w + gap), top + Math.floor(at / 3) * (h + gap)];
          const inner = { x: x + 3.5, w: w - 7 };
          const chapter = pages[number - 1];
          const quote = headline ? twoLines(oneLine(headline, locale), inner.w) : [];
          return (
            shape({ x, y, w, h }, WHITE) +
            shape({ x, y, w, h: 3.2 }, chapter ? this.chapterColor(chapter) : RED) +
            words('p', title, { ...inner, y: y + 5.5 }, 'strong', 12) +
            quote
              .map((line, n) =>
                words('p', line, { ...inner, y: y + 11.2 + n * 5.9 }, 'display', 14.5),
              )
              .join('') +
            words('p', String(number), { ...inner, y: y + h - 8.5 }, 'display', 17, 'right')
          );
        })
        .join('')
    );
  }

  /** The bar that a row of cards hangs from. The first ones on the front hang from the awning. */
  private rails({ kind, cards }: Page): string {
    if (kind === 'wall') return '';
    const rows = [...new Set(cards.map(({ y }) => y))].slice(kind === 'front' ? 1 : 0);
    if (kind === 'darkroom') return rows.map((y) => this.dryingLine(y)).join('');
    return rows.map((y) => this.band(y - RAIL.above, RAIL.h, INK)).join('');
  }

  /** Hangs through in the middle, so the pegs of a wide and of a narrow card both reach it. */
  private dryingLine(y: number): string {
    const { bleedMm, trimWidthMm } = this.layout.spec;
    const w = trimWidthMm + 2 * bleedMm;
    return picture({ x: -bleedMm, y: y - 6.4, w, h: 6.4 }, dryingLineSvg);
  }

  /** Fills what stays empty: lines to write on, or the kiosk itself. */
  private rest({ kind, rest, entries }: Page): string {
    const { trimWidthMm, trimHeightMm, bleedMm } = this.layout.spec;
    const { margin, bottom } = this.template;
    const floor = trimHeightMm - bottom;
    if (kind === 'notes') {
      const y = 50;
      const card = { x: margin, y, w: trimWidthMm - 2 * margin, h: floor - y - 4 };
      const lines = Math.floor((card.h - 14) / 11);
      return (
        this.band(y - RAIL.above, RAIL.h, INK) +
        shape(card, WHITE) +
        pegs(card) +
        Array.from({ length: lines }, (_, at) =>
          shape({ x: card.x + 8, y: y + 19 + at * 11, w: card.w - 16, h: 0.35 }, '#8FA3C2'),
        ).join('')
      );
    }
    const room = rest?.h ?? (kind === 'contents' ? floor - rackBottom(entries.length) : 0);
    if (room < 48) return '';
    const h = Math.min(room, 130);
    const w = h * kioskAspectRatio;
    return (
      this.band(floor - 5, bottom + 5 + bleedMm, kind === 'front' ? INK : WHITE) +
      picture(
        { x: (trimWidthMm - w) / 2, y: floor - h, w, h },
        kioskSvg(kind === 'front' ? RED : GREEN),
      )
    );
  }

  private foot({ number, kind }: Page): string {
    if (kind === 'cover') return '';
    const { spec, words: text } = this.layout;
    const { margin, bottom } = this.template;
    const w = (spec.trimWidthMm - 2 * margin) / 4;
    const y = spec.trimHeightMm - bottom + 6;
    return (
      `<div style="color:${onDark.has(kind) ? WHITE : INK}">` +
      words('p', 'Family Gazette', { x: margin, y, w }, 'strong', 12) +
      words('p', text.period, { x: margin + w, y, w: 2 * w }, 'strong', 12, 'center') +
      `${words('p', String(number), { x: margin + 3 * w, y, w }, 'strong', 12, 'right')}</div>`
    );
  }

  private card(page: Page, card: Card): string {
    const from =
      page.photos.length +
      page.cards.slice(0, page.cards.indexOf(card)).flatMap(({ photos }) => photos).length;
    if (page.kind === 'wall') return this.hung(page, card, from);
    const mixed = page.kind === 'front' || page.kind === 'darkroom';
    const drawn =
      shape(card, paperOf(card, mixed)) +
      `<article data-message="${card.messageId}">` +
      card.photos.map((photo, index) => this.photo(page, photo, from + index)).join('') +
      `${textOf(card.lines, this.template.styles)}</article>${pegs(card)}`;
    if (page.kind !== 'darkroom') return drawn;
    // Photos on a line never hang quite straight.
    const tilt = card.w > 100 ? -0.5 : (TILTS[card.tone % TILTS.length] ?? 0);
    const origin = `${card.x + card.w / 2}mm ${card.y}mm`;
    return `<div class="tilted" style="transform-origin:${origin};transform:rotate(${tilt}deg)">${drawn}</div>`;
  }

  /** Photos in frames with their words on the wall, or words alone in a frame, as a poster. */
  private hung(page: Page, card: Card, from: number): string {
    const { template } = this;
    const frame = (at: Rect, tone: number, paper: string) => {
      const color = frameColors[tone % frameColors.length] ?? INK;
      const border = template.wall?.border ?? 0;
      const inner = {
        x: at.x + border,
        y: at.y + border,
        w: at.w - 2 * border,
        h: at.h - 2 * border,
      };
      const string = { x: at.x + (at.w - STRING.w) / 2, y: at.y - STRING.h, ...STRING };
      return picture(string, stringSvg) + shape(at, color) + shape(inner, paper);
    };
    // Words of a long message stand on the wall itself, and short ones without a photo on paper.
    const onPaper = card.poster === true;
    const color = onPaper ? INK : wallpapers[page.hanging?.wall?.color ?? 'sky'].words;
    return (
      (onPaper ? frame(card, card.tone, paperOf(card)) : '') +
      card.photos
        .map((photo, index) =>
          photo.frame ? frame(photo.frame, card.tone + index, wallColors.mat) : '',
        )
        .join('') +
      `<article data-message="${card.messageId}" style="color:${color}">` +
      card.photos.map((photo, index) => this.photo(page, photo, from + index)).join('') +
      `${textOf(card.lines, template.styles)}</article>`
    );
  }

  private photo(page: Page, photo: PlacedPhoto, index: number): string {
    if (this.options.missing.has(photo.mediaId)) {
      return `<div class="photo missing" style="${box(photo)}"></div>`;
    }
    const alt = escape(this.authors.get(photo.mediaId) ?? '');
    return `<img class="photo" style="${box(photo)}" alt="${alt}" src="/${photoPath(page.number, index)}">`;
  }
}

/**
 * The edition as one HTML document with a section per page. Everything in it has a fixed place, so
 * the browser only draws and decides nothing. Text of the family is always escaped.
 */
export const editionHtml = (
  layout: LayoutSnapshot,
  content: ContentSnapshot,
  options: HtmlOptions,
): string => new Drawing(layout, content, options).document();
