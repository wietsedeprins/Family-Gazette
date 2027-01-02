import { kioskAspectRatio, kioskPapers } from '@fgos/design';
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
  /** The same on the page that looks like a darkroom, or null for a design without one. */
  darkroomTop: number | null;
  /** How many birthdays fit on the page with the cake and on one after it, or null without them. */
  birthdays: { first: number; next: number } | null;
  /** How many bells hang on the page with what is coming, or null without that page. */
  bells: number | null;
  /** Whether the last page tells who made the gazette. */
  colophon: boolean;
  /** From the last message to the bottom edge, with the page number in it. */
  bottom: number;
  entriesPerPage: number;
  /** Where the cover shows photos, if there are any. */
  coverPhotos: readonly Rect[];
  styles: Readonly<Record<TextStyle, StyleRule>>;
  /** How whole photos hang in frames on a wall, or null for a design that cuts them to fit. */
  wall: WallRules | null;
}

/** The measures of design "De fotomuur". */
export interface WallRules {
  /** Where the frames start, below the edge of the page or below the title of a chapter. */
  top: number;
  chapterTop: number;
  /** From the last frame to the bottom edge, with the skirting board in it. */
  bottom: number;
  /** The frame around a photo, and the white between the frame and the photo. */
  border: number;
  mat: number;
  /** Between two frames next to each other, and below each other: a frame hangs from a string. */
  gapX: number;
  gapY: number;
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

/** Design "De krantenkiosk". A change of any measure is a new version, or old editions would shift. */
const gazette: Template = {
  name: 'kiosk',
  version: 1,
  publicationType: 'gazette',
  margin: 13,
  gutter: 5.5,
  rowGap: 9,
  padding: 4,
  frontTop: 83,
  chapterTop: 62,
  top: 31,
  darkroomTop: null,
  birthdays: null,
  bells: null,
  colophon: false,
  bottom: 19,
  entriesPerPage: 12,
  coverPhotos: [],
  styles,
  wall: null,
};

/** Version 2 hangs one page with only photos in the darkroom, design "De donkere kamer". */
const withDarkroom: Template = { ...gazette, version: 2, darkroomTop: 53 };

/** Version 3 ends with the birthdays of the family, design "De bakkerij". */
const withBirthdays: Template = { ...withDarkroom, version: 3, birthdays: { first: 9, next: 16 } };

/** Version 4 tells on the last page who made it, design "De voordeur". */
const withColophon: Template = { ...withBirthdays, version: 4, colophon: true };

const wall: WallRules = {
  top: 15,
  chapterTop: 52,
  bottom: 23,
  border: 2.9,
  mat: 3,
  gapX: 6,
  gapY: 8.5,
};
const wallStyles: Template['styles'] = {
  ...styles,
  lead: { ...styles.lead, size: 28, leading: 31 },
};

/** Version 5 shows every photo whole, in frames on a wall, design "De fotomuur". */
const onWall: Template = {
  ...withColophon,
  version: 5,
  darkroomTop: null,
  styles: wallStyles,
  wall,
};

/** Version 6 tells what is coming, with room to answer, design "De beiaard". */
const withBelfry: Template = { ...onWall, version: 6, bells: 3 };

/** The kiosk on the cover of a yearbook, with family photos on the papers in its rack. */
export const coverKiosk: Rect = { x: 33, y: 49, w: 144, h: 144 / kioskAspectRatio };
const onCover = ({ x, y, w, h }: Rect): Rect => ({
  x: coverKiosk.x + x * coverKiosk.w,
  y: coverKiosk.y + y * coverKiosk.h,
  w: w * coverKiosk.w,
  h: h * coverKiosk.h,
});

const yearbook: Template = {
  ...gazette,
  publicationType: 'yearbook',
  chapterTop: 56,
  coverPhotos: kioskPapers.map(onCover),
};

export const templates: readonly Template[] = [
  gazette,
  withDarkroom,
  withBirthdays,
  withColophon,
  { ...gazette, publicationType: 'special' },
  { ...withDarkroom, publicationType: 'special' },
  { ...withBirthdays, publicationType: 'special' },
  { ...withColophon, publicationType: 'special' },
  { ...onWall, publicationType: 'special' },
  onWall,
  { ...withBelfry, publicationType: 'special' },
  withBelfry,
  yearbook,
  { ...yearbook, version: 2, styles: wallStyles, wall: { ...wall, top: 14, bottom: 22 } },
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
