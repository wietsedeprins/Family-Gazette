import { frameColors, wallColors, wallpapers } from '@fgos/design';
import {
  AWNING_TOP,
  CREAM,
  FRONT_BAND,
  GREEN,
  INK,
  paperOf,
  RED,
  SKIRTING,
  STRIPE,
  WHITE,
} from './html.js';
import type { LayoutSnapshot, Page, Rect } from './layout.js';
import { templateFor } from './template.js';
import { fitSize, points } from './text.js';
import type { PublicationType } from '@fgos/domain';

export interface SketchText {
  x: number;
  /** Of the line that the letters stand on. */
  y: number;
  w: number;
  text: string;
  /** In millimetres, as everything here. */
  size: number;
  color: string;
  large: boolean;
}

/** A page in a few flat shapes, for a screen that shows how it would look before it is made. */
export interface Sketch {
  ground: string;
  shapes: (Rect & { color: string })[];
  photos: (Rect & { mediaId: string })[];
  texts: SketchText[];
}

const round = (value: number) => Math.round(value * 100) / 100;

export function sketchPage(layout: LayoutSnapshot, page: Page, type: PublicationType): Sketch {
  const { trimWidthMm: width, trimHeightMm: height } = layout.spec;
  const { styles, wall, margin } = templateFor(type, layout.template.name, layout.template.version);
  const paper = page.hanging?.wall && wallpapers[page.hanging.wall.color];
  const shapes: Sketch['shapes'] = [];
  const texts: SketchText[] = [];
  const add = (rect: Rect, color: string) => shapes.push({ ...rect, color });
  const title = (text: string, y: number, size: number, color: string, large = true) => {
    const w = width - 2 * margin;
    const fitted = fitSize(text, large ? 'display' : 'strong', points(size), w);
    const base = round(y + points(size) * 0.9);
    texts.push({ text, x: margin, y: base, w, size: round(fitted), color, large });
  };

  if (page.kind === 'front') {
    add({ x: 0, y: 0, w: width, h: FRONT_BAND }, INK);
    const stripe = width / 10;
    for (let at = 0; at < 10; at += 1) {
      add({ x: at * stripe, y: AWNING_TOP, w: stripe, h: 24 }, at % 2 === 0 ? RED : WHITE);
    }
    title(layout.words.title, 18, 56, WHITE);
  }
  if (page.hanging?.wall && paper) {
    const pairs = Math.ceil(width / (2 * STRIPE));
    for (let at = 0; at < pairs; at += 1) {
      add({ x: at * 2 * STRIPE, y: 0, w: STRIPE, h: height }, paper.light);
    }
    const floor = height - SKIRTING.h;
    const { panel } = page.hanging.wall;
    if (panel !== null) {
      add({ x: 0, y: panel, w: width, h: floor - panel }, wallColors.panel);
      add({ x: 0, y: panel, w: width, h: 3.4 }, wallColors.edge);
    }
    add({ x: 0, y: floor - SKIRTING.edge, w: width, h: SKIRTING.edge }, wallColors.edge);
    add({ x: 0, y: floor, w: width, h: SKIRTING.h }, wallColors.skirting);
  }
  if (page.chapter && paper) {
    title(page.chapter.title, 13, 42, paper.words);
    if (page.chapter.headline) title(page.chapter.headline, 32, 14, paper.words, false);
  }

  const frame = (at: Rect, tone: number, inside: string) => {
    const border = wall?.border ?? 0;
    add(at, frameColors[tone % frameColors.length] ?? INK);
    const [w, h] = [at.w - 2 * border, at.h - 2 * border];
    add({ x: at.x + border, y: at.y + border, w, h }, inside);
  };
  for (const card of page.cards) {
    const onPaper = paper === undefined || card.poster === true;
    if (!paper) add(card, paperOf(card));
    else if (card.poster) frame(card, card.tone, paperOf(card));
    if (paper) {
      card.photos.forEach((photo, at) => {
        if (photo.frame) frame(photo.frame, card.tone + at, wallColors.mat);
      });
    }
    for (const { x, y, w, text, style } of card.lines) {
      const { face, size, leading } = styles[style];
      texts.push({
        x,
        y: round(y + points(leading / 2 + size * 0.35)),
        w,
        text,
        size: round(points(size)),
        color: onPaper ? INK : paper.words,
        large: face === 'display',
      });
    }
  }
  return {
    ground: paper?.dark ?? (page.kind === 'front' ? GREEN : CREAM),
    shapes: shapes.map(({ x, y, w, h, color }) => ({
      x: round(x),
      y: round(y),
      w: round(w),
      h: round(h),
      color,
    })),
    photos: page.cards.flatMap(({ photos }) =>
      photos.map(({ x, y, w, h, mediaId }) => ({ x, y, w, h, mediaId })),
    ),
    texts,
  };
}
