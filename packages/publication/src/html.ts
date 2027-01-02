import {
  awningHeight,
  awningSvg,
  kioskAspectRatio,
  kioskSvg,
  pegAspectRatio,
  pegSvg,
} from '@fgos/design';
import type { ContentSnapshot } from './content.js';
import type { Card, LayoutSnapshot, Page, PlacedLine, PlacedPhoto, Rect } from './layout.js';
import { pageSizeWithBleed } from './spec.js';
import { coverKiosk, type Template, templateFor } from './template.js';
import { type Face, fitSize, isBorrowed, points, typeset, wrap } from './text.js';

const INK = '#17355F';
const WHITE = '#FFFFFF';
const CREAM = '#FFF4DF';
const RED = '#C4262A';
const GREEN = '#2F7D6B';
const YELLOW = '#F2B544';
const APRICOT = '#F7B38D';
/** Of a message without a photo, which hangs there as a poster. */
const POSTERS = ['#FFD36B', '#BFD9E8', '#F9C9B0', '#FFFFFF', '#F6C6CD'] as const;
/** Of the chapters, on the contents page and above the chapter itself. */
const CHAPTERS = [RED, GREEN, INK, YELLOW] as const;
const PEG = { w: 9 * pegAspectRatio, h: 9 };
const RAIL = { above: 2.6, h: 2.1 };
/** The papers on the contents page, three across. */
const RACK = { top: 39, h: 33, gap: 4.8 };
const rackBottom = (papers: number) => RACK.top + Math.ceil(papers / 3) * (RACK.h + RACK.gap);

export interface HtmlOptions {
  /** Draws what is cut off again around each page. */
  bleed: boolean;
  /** Photos that are not in the storage; an empty frame takes their place. */
  missing: ReadonlySet<string>;
}

const families: Record<Face, string> = {
  display: "font-family:Caprasimo,'Nunito Sans','Noto Emoji';font-weight:800",
  body: "font-family:'Nunito Sans','Noto Emoji';font-weight:500",
  strong: "font-family:'Nunito Sans','Noto Emoji';font-weight:800",
};

/** Paths of the style sheets that the page asks for. */
export const fontStyleSheets = [
  'caprasimo/400.css',
  'nunito-sans/500.css',
  'nunito-sans/800.css',
  'noto-emoji/400.css',
] as const;

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
/** A browser would draw `ć` as a loose accent next to a `c` when the font has no `ć`. */
const inFace = (text: string, face: Face) =>
  [...text]
    .map((character) =>
      isBorrowed(character, face) ? `<b>${escape(character)}</b>` : escape(character),
    )
    .join('')
    .replaceAll('</b><b>', '');
const box = ({ x, y, w, h }: Rect) => `left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm`;
const oneLine = (text: string, locale: string) => typeset(text, locale).join(' ');

/** All photos of a page, in a fixed order: the index is part of the address of the photo. */
export const photosOn = ({ photos, cards }: Page): PlacedPhoto[] => [
  ...photos,
  ...cards.flatMap((card) => card.photos),
];
export const photoPath = (page: number, index: number) => `photos/${page}/${index}.jpg`;

/** A line of text that the design places, as large as fits. */
function words(
  tag: 'h1' | 'h2' | 'p',
  text: string,
  { x, y, w }: Omit<Rect, 'h'>,
  face: Face,
  size: number,
  align: 'left' | 'center' | 'right' = 'left',
): string {
  const fitted = Math.floor(fitSize(text, face, size, w / points(1)) * 10) / 10;
  return (
    `<${tag} class="line ${face}" style="left:${x}mm;top:${y}mm;width:${w}mm;` +
    `font-size:${fitted}pt;line-height:${points(size) * 1.1}mm;text-align:${align}">` +
    `${inFace(text, face)}</${tag}>`
  );
}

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

const shape = (rect: Rect, color: string) =>
  `<div class="shape" style="${box(rect)};background:${color}"></div>`;
/** A drawing of ours, next to the words, so it says nothing to a screen reader. */
const picture = (rect: Rect, svg: string) =>
  `<div class="shape drawing" aria-hidden="true" style="${box(rect)}">${svg}</div>`;
/** One peg for a narrow card, two for a wide one. They end above the first line of the card. */
const pegs = ({ x, y, w }: Rect) =>
  (w > 100 ? [0.15, 0.85] : [0.5])
    .map((at) => picture({ x: x + w * at - PEG.w / 2, y: y - 5.9, ...PEG }, pegSvg))
    .join('');

/** A quote in large letters, on two lines at most. */
function twoLines(text: string, width: number): string[] {
  const lines = wrap(text, 'display', points(14.5), width);
  const [first, second] = lines;
  if (!first || !second || lines.length === 2) return lines;
  const shorter = second.split(' ');
  const room = (words: string[]) =>
    fitSize(`${words.join(' ')}…`, 'display', 14.5, width / points(1));
  while (shorter.length > 1 && room(shorter) < 14.5) shorter.pop();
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
${fontStyleSheets.map((path) => `<link rel="stylesheet" href="/fonts/${path}">`).join('')}
<style>
@page{size:${sheet.widthMm}mm ${sheet.heightMm}mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0;font-synthesis:none}
body{color:${INK};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{position:relative;overflow:hidden;break-after:page;width:${sheet.widthMm}mm;height:${sheet.heightMm}mm}
.sheet:last-child{break-after:auto}
@media screen{.sheet{width:${even(sheet.widthMm)}px;height:${even(sheet.heightMm)}px}}
.page{position:absolute;left:${bleed}mm;top:${bleed}mm;width:${spec.trimWidthMm}mm;height:${spec.trimHeightMm}mm}
.line,.card,.photo,.shape{position:absolute}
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
      `<div class="page">${this.head(page)}${this.rails(page)}${cards}${this.rest(page)}${this.foot(page)}</div></section>`
    );
  }

  private get isGazette(): boolean {
    return this.publicationType !== 'yearbook';
  }

  private ground({ kind, number }: Page): string {
    if (kind === 'front') return GREEN;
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
          `${this.band(edge, 50 - edge, INK)}<div style="color:${WHITE}">` +
          words('p', text.period, { ...half, x: margin }, 'strong', 13) +
          words('p', from, { ...half, x: margin + row.w / 2 + 2 }, 'strong', 13, 'right') +
          `${words('h1', title, { ...row, y: 18 }, 'display', 56, 'center')}</div>` +
          this.awning(47, 10, RED)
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
    const rows = [...new Set(cards.map(({ y }) => y))].slice(kind === 'front' ? 1 : 0);
    return rows.map((y) => this.band(y - RAIL.above, RAIL.h, INK)).join('');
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
      `<div style="color:${kind === 'front' ? WHITE : INK}">` +
      words('p', 'Family Gazette', { x: margin, y, w }, 'strong', 12) +
      words('p', text.period, { x: margin + w, y, w: 2 * w }, 'strong', 12, 'center') +
      `${words('p', String(number), { x: margin + 3 * w, y, w }, 'strong', 12, 'right')}</div>`
    );
  }

  private card(page: Page, card: Card): string {
    const from =
      page.photos.length +
      page.cards.slice(0, page.cards.indexOf(card)).flatMap(({ photos }) => photos).length;
    const poster = POSTERS[card.tone % POSTERS.length] ?? WHITE;
    const onFront = page.kind === 'front' && card.tone % 2 === 1 ? CREAM : WHITE;
    return (
      shape(card, card.photos.length > 0 ? onFront : poster) +
      `<article data-message="${card.messageId}">` +
      card.photos.map((photo, index) => this.photo(page, photo, from + index)).join('') +
      `${textOf(card.lines, this.template.styles)}</article>${pegs(card)}`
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
