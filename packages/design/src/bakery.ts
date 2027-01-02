/** The drawings of design "De bakkerij", shared by web, app and print. Flat colours only. */
export const bakeryColors = {
  crust: '#D99A4E',
  score: '#FBE3B4',
  /** The counter, and the edge below it. */
  counter: '#8A4B2A',
  edge: '#4E2A1C',
  cream: '#FFF4DF',
} as const;

const INK = '#17355F';
const WHITE = '#FFFFFF';
const RED = '#C4262A';
const GREEN = '#2F7D6B';
const FLAME = '#FFD36B';
/** Around the flame, or it disappears against a light sky. */
const EMBER = '#DD5A24';
const PLATE = '#C9CFDA';

const svg = (viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
const rect = (x: number, y: number, width: number, height: number, fill: string, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" rx="${rx}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

/** Of the upper layer, so that cakes next to each other are not the same. */
export const cakeIcings = ['#F08FA0', FLAME, '#BFD9E8', '#8FB8A6'] as const;
const MOST_CANDLES = 8;
/** As many as the age, until the cake is full. Six when nobody told the year. */
export const candlesFor = (age: number | null) => Math.min(age ?? 6, MOST_CANDLES);

const CAKE = { y: 16, w: 220, h: 216 };
export const cakeAspectRatio = CAKE.w / CAKE.h;

/** A cake on a stand, in two layers. */
export function cakeSvg(candles: number, icing: string = cakeIcings[0]): string {
  const count = Math.min(Math.max(0, candles), MOST_CANDLES);
  return svg(
    `0 ${CAKE.y} ${CAKE.w} ${CAKE.h}`,
    path('M92 196h36l14 34H78z', PLATE) +
      `<ellipse cx="110" cy="196" rx="104" ry="13" fill="${WHITE}"/>` +
      rect(28, 124, 164, 68, bakeryColors.cream, 8) +
      rect(28, 150, 164, 12, RED) +
      rect(52, 70, 116, 58, icing, 8) +
      path(
        'M28 124h164v14q-10 14-20 0-10 14-21 0-10 14-20 0-10 14-21 0-10 14-20 0-10 14-21 0-10 14-20 0-11 14-21 0z',
        WHITE,
      ) +
      path(
        'M52 70h116v12q-10 12-19 0-10 12-20 0-9 12-19 0-10 12-19 0-10 12-20 0-9 12-19 0z',
        WHITE,
      ) +
      Array.from({ length: count }, (_, at) => {
        const x = 110 + (at - (count - 1) / 2) * 13;
        return (
          rect(x - 3, 40, 6, 30, [RED, INK, GREEN][at % 3] ?? RED) +
          path(`M${x} 18q11 14 0 21q-11-7 0-21z`, EMBER) +
          path(`M${x} 26q5 8 0 12q-5-4 0-12z`, FLAME)
        );
      }).join(''),
  );
}

const cookie = (x: number, y: number, r: number) =>
  circle(x, y, r, bakeryColors.crust) +
  [
    [-0.4, -0.3],
    [0.35, -0.45],
    [0.05, 0.05],
    [-0.35, 0.4],
    [0.45, 0.3],
  ]
    .map(([a = 0, b = 0]) => circle(x + a * r, y + b * r, r * 0.15, bakeryColors.edge))
    .join('');

/** An open tin with three cookies, for the question about ours. */
export const cookieTinSvg = svg(
  '20 0 196 214',
  path('M30 64L196 8l12 34L42 98z', RED) +
    path('M36 78L202 22l3 9L39 87z', WHITE) +
    cookie(70, 112, 30) +
    cookie(126, 100, 33) +
    cookie(178, 116, 28) +
    rect(26, 124, 188, 86, RED, 10) +
    rect(26, 146, 188, 40, WHITE) +
    // Without letters, because a picture on the website has no fonts of ours.
    circle(120, 166, 13, bakeryColors.crust) +
    circle(115, 162, 2, bakeryColors.edge) +
    circle(125, 165, 2, bakeryColors.edge) +
    circle(118, 171, 2, bakeryColors.edge),
);

/** One cut in the crust of a loaf. Repeats downwards. */
export const loafCutSvg = svg(
  '0 0 50 24',
  `<path d="M12 19L38 9" fill="none" stroke="${bakeryColors.score}" stroke-width="7" stroke-linecap="round"/>`,
);
