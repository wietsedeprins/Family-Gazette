/** The drawings of design "De sleutelkast", shared by web, app and print. Flat colours only. */
const LAMP = '#FFD36B';
const GREY = '#C9CDD6';
const WOOD = '#8A4B2A';

export const keyColors = {
  /** The back of the cabinet, and what shows through the eye of a key. */
  cabinet: '#0F2545',
  wood: WOOD,
  tag: '#F7B38D',
  /** A tag that asks for attention. */
  urgent: '#F08FA0',
} as const;
const { cabinet } = keyColors;

const metals = {
  gold: [LAMP, '#D99A2B'],
  silver: [GREY, '#9AA3B0'],
} as const;
export type KeyMetal = keyof typeof metals;

const rect = (x: number, y: number, w: number, h: number, fill: string, radius = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}"/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;

/** What a hand holds, and the teeth that fit one lock. */
const shapes = {
  round: {
    bow: (fill: string) => circle(50, 46, 40, fill) + circle(50, 46, 20, cabinet),
    bit: 'h36v18h-14v12h14v18h-36z',
  },
  square: {
    bow: (fill: string) => rect(10, 8, 80, 74, fill, 14) + rect(32, 28, 36, 34, cabinet, 6),
    bit: 'h28v14h12v14h-12v20h-28z',
  },
  clover: {
    bow: (fill: string) =>
      path(
        'M50 2c14 0 22 10 20 20 12-4 24 4 24 18s-14 20-24 16c0 14-8 24-20 24s-20-10-20-24C20 60 6 54 6 40s12-22 24-18C28 12 36 2 50 2z',
        fill,
      ) + circle(50, 40, 12, cabinet),
    bit: 'h40v14h-12v10h12v24h-40z',
  },
} as const;
export type KeyShape = keyof typeof shapes;
export const keyShapes = Object.keys(shapes) as KeyShape[];

const hook =
  rect(38, -26, 24, 16, WOOD) +
  `<path d="M50-12v22q0 14 12 12" fill="none" stroke="${GREY}" stroke-width="6"/>`;

export const keyAspectRatio = 110 / 256;
/** A key on its hook. Stands on the back of the cabinet, in `keyColors.cabinet`. */
export function keySvg(shape: KeyShape, metal: KeyMetal = 'gold'): string {
  const { bow, bit } = shapes[shape];
  const [fill, collar] = metals[metal];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -28 110 256">${hook}` +
    `<g transform="translate(0 12) scale(.92)">${rect(42, 78, 16, 150, fill)}` +
    `${rect(36, 84, 28, 10, collar)}${path(`M56 170${bit}`, fill)}${bow(fill)}</g></svg>`
  );
}
