import type { ContentSnapshot } from './content.js';
import type { Card, LayoutSnapshot, Page, PlacedLine, PlacedPhoto, Rect } from './layout.js';
import { pageSizeWithBleed } from './spec.js';
import { type Template, templateFor } from './template.js';
import { type Face, fitSize, isBorrowed, points, typeset } from './text.js';

const INK = '#17355F';
const PAPER = '#FFF4DF';
const TONES = ['#FFD36B', '#F7B38D', '#BFD9CF', '#F6C6CD', '#C9D6EA', '#FFFFFF'] as const;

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

class Drawing {
  private readonly authors: ReadonlyMap<string, string>;
  private readonly template: Template;

  constructor(
    private readonly layout: LayoutSnapshot,
    content: ContentSnapshot,
    private readonly options: HtmlOptions,
  ) {
    const { name, version } = layout.template;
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
.sheet{position:relative;overflow:hidden;break-after:page;background:${PAPER};width:${sheet.widthMm}mm;height:${sheet.heightMm}mm}
.sheet:last-child{break-after:auto}
.page{position:absolute;left:${bleed}mm;top:${bleed}mm;width:${spec.trimWidthMm}mm;height:${spec.trimHeightMm}mm}
.line,.card,.photo,.shape{position:absolute}
.line{white-space:pre}
b{${families.strong}}
.photo{display:block;object-fit:cover}
.missing{background:#D9DEE6}
${Object.entries(families)
  .map(([name, rule]) => `.${name}{${rule}}`)
  .join('')}
${styles.join('')}
</style></head><body>${pages.map((page) => this.sheet(page)).join('')}</body></html>`;
  }

  private sheet(page: Page): string {
    return `<section class="sheet" data-page="${page.number}"><div class="page">${this.head(
      page,
    )}${page.cards.map((card) => this.card(page, card)).join('')}${this.foot(page)}</div></section>`;
  }

  /** A band over the full width, that runs on into the bleed. */
  private band(height: number): string {
    const { bleedMm, trimWidthMm } = this.layout.spec;
    const rect = { x: -bleedMm, y: -bleedMm, w: trimWidthMm + 2 * bleedMm, h: height + bleedMm };
    return `<div class="shape" style="${box(rect)};background:${INK}"></div>`;
  }

  private head(page: Page): string {
    const { spec, words: text, locale } = this.layout;
    const { margin, frontTop, chapterTop } = this.template;
    const row = { x: margin, w: spec.trimWidthMm - 2 * margin };
    const title = oneLine(text.title, locale);
    switch (page.kind) {
      case 'front':
        return (
          `${this.band(frontTop - 14)}<div style="color:${PAPER}">` +
          words('h1', title, { ...row, y: 20 }, 'display', 54) +
          `${words('p', `${text.period} · ${oneLine(text.from, locale)}`, { ...row, y: 48 }, 'strong', 15)}</div>`
        );
      case 'cover':
        return (
          `${this.band(spec.trimHeightMm + spec.bleedMm)}<div style="color:${PAPER}">` +
          words('h1', title, { ...row, y: 54 }, 'display', 60, 'center') +
          words('p', text.period, { ...row, y: 90 }, 'display', 30, 'center') +
          words('p', oneLine(text.from, locale), { ...row, y: 110 }, 'strong', 15, 'center') +
          `</div>${page.photos.map((photo, index) => this.photo(page, photo, index)).join('')}`
        );
      case 'contents':
        return (
          words('h2', text.contents, { ...row, y: 22 }, 'display', 34) +
          page.entries
            .map(({ title: name, headline, page: number }, at) => {
              const y = 46 + at * 11.5;
              return (
                words('p', name, { x: margin, y, w: 46 }, 'strong', 13) +
                (headline
                  ? words(
                      'p',
                      oneLine(headline, locale),
                      { x: margin + 48, y, w: row.w - 66 },
                      'body',
                      13,
                    )
                  : '') +
                words(
                  'p',
                  String(number),
                  { x: margin + row.w - 16, y, w: 16 },
                  'strong',
                  13,
                  'right',
                )
              );
            })
            .join('')
        );
      case 'notes':
        return words('h2', text.notes, { ...row, y: 22 }, 'display', 24);
      case 'stories': {
        if (!page.chapter) {
          return words('p', title, { ...row, y: 15 }, 'strong', 12);
        }
        const { title: name, headline } = page.chapter;
        return (
          `${this.band(chapterTop - 12)}<div style="color:${PAPER}">` +
          words('h2', name, { ...row, y: 16 }, 'display', 38) +
          (headline ? words('p', oneLine(headline, locale), { ...row, y: 34 }, 'strong', 14) : '') +
          '</div>'
        );
      }
    }
  }

  private foot({ number, kind }: Page): string {
    if (kind === 'cover') return '';
    const { spec, words: text } = this.layout;
    const { margin, bottom } = this.template;
    const row = { x: margin, y: spec.trimHeightMm - bottom + 5, w: spec.trimWidthMm - 2 * margin };
    return (
      words('p', text.period, { ...row, w: row.w - 20 }, 'strong', 12) +
      words('p', String(number), { ...row, x: row.x + row.w - 16, w: 16 }, 'strong', 12, 'right')
    );
  }

  private card(page: Page, card: Card): string {
    const from =
      page.photos.length +
      page.cards.slice(0, page.cards.indexOf(card)).flatMap(({ photos }) => photos).length;
    const color = TONES[card.tone % TONES.length];
    return (
      `<div class="card" style="${box(card)};background:${color}"></div>` +
      `<article data-message="${card.messageId}">` +
      card.photos.map((photo, index) => this.photo(page, photo, from + index)).join('') +
      `${textOf(card.lines, this.template.styles)}</article>`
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
