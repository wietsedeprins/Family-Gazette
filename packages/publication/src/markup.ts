import type { Rect } from './layout.js';
import { type Face, fitSize, isBorrowed, points } from './text.js';

export const families: Record<Face, string> = {
  display: "font-family:Caprasimo,'Nunito Sans','Noto Emoji';font-weight:800",
  body: "font-family:'Nunito Sans','Noto Emoji';font-weight:500",
  strong: "font-family:'Nunito Sans','Noto Emoji';font-weight:800",
};

/** Paths of the style sheets that the page asks for. */
const fontStyleSheets = [
  'caprasimo/400.css',
  'nunito-sans/500.css',
  'nunito-sans/800.css',
  'noto-emoji/400.css',
] as const;
export const fontLinks = fontStyleSheets
  .map((path) => `<link rel="stylesheet" href="/fonts/${path}">`)
  .join('');

export const escape = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
/** A browser would draw `ć` as a loose accent next to a `c` when the font has no `ć`. */
export const inFace = (text: string, face: Face) =>
  [...text]
    .map((character) =>
      isBorrowed(character, face) ? `<b>${escape(character)}</b>` : escape(character),
    )
    .join('')
    .replaceAll('</b><b>', '');
export const box = ({ x, y, w, h }: Rect) => `left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm`;
/** A line of text that the design places, as large as fits. */
export function words(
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

export const shape = (rect: Rect, color: string) =>
  `<div class="shape" style="${box(rect)};background:${color}"></div>`;
/** A drawing of ours, next to the words, so it says nothing to a screen reader. */
export const picture = (rect: Rect, svg: string) =>
  `<div class="shape drawing" aria-hidden="true" style="${box(rect)}">${svg}</div>`;
