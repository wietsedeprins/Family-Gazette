import type { PublicationType } from '@fgos/domain';
import type { Rect, TextStyle } from './layout.js';
import { type Face, points } from './text.js';

export interface StyleRule {
  face: Face;
  /** In points. Nothing that is read is smaller than 12 (11 for the original next to it). */
  size: number;
  leading: number;
}

/** The measures of a design. What it looks like is in the theme with the same name. */
export interface Template {
  name: string;
  version: number;
  publicationType: PublicationType;
  /** From the edge of the page to the messages. */
  margin: number;
  /** Between two cards, across and down. */
  gutter: number;
  rowGap: number;
  padding: number;
  /** Where the messages start on the front page, on a page that opens a chapter, and elsewhere. */
  frontTop: number;
  chapterTop: number;
  top: number;
  /** From the last message to the bottom edge, with the page number in it. */
  bottom: number;
  entriesPerPage: number;
  /** Where the cover shows photos, if there are any. */
  coverPhotos: readonly Rect[];
  styles: Readonly<Record<TextStyle, StyleRule>>;
}

const styles: Template['styles'] = {
  lead: { face: 'display', size: 24, leading: 27 },
  feature: { face: 'display', size: 18, leading: 21.5 },
  story: { face: 'display', size: 14, leading: 17 },
  headline: { face: 'display', size: 30, leading: 33 },
  body: { face: 'body', size: 12.5, leading: 17.5 },
  original: { face: 'body', size: 12, leading: 15.5 },
  byline: { face: 'strong', size: 12, leading: 16 },
};

export const leadingOf = ({ styles }: Template, style: TextStyle) => points(styles[style].leading);

/** Filled in per design; a change of any measure is a new version, or old editions would shift. */
const gazette: Template = {
  name: 'basis',
  version: 1,
  publicationType: 'gazette',
  margin: 14,
  gutter: 6,
  rowGap: 9,
  padding: 4,
  frontTop: 84,
  chapterTop: 62,
  top: 30,
  bottom: 20,
  entriesPerPage: 12,
  coverPhotos: [],
  styles,
};

export const templates: readonly Template[] = [
  gazette,
  { ...gazette, publicationType: 'special' },
  {
    ...gazette,
    publicationType: 'yearbook',
    chapterTop: 58,
    coverPhotos: [0, 1, 2, 3, 4, 5].map((at) => ({ x: 56.5 + at * 16.4, y: 168, w: 14, h: 14 })),
  },
];

/** The newest version, or the one that an older edition was made with. */
export function templateFor(type: PublicationType, name?: string, version?: number): Template {
  const found = templates
    .filter((template) => template.publicationType === type)
    .filter((template) => name === undefined || template.name === name)
    .filter((template) => version === undefined || template.version === version)
    .sort((a, b) => b.version - a.version)[0];
  if (!found) throw new Error(`Unknown template: ${name} ${version}`);
  return found;
}
