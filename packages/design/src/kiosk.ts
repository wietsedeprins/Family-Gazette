/** The drawings of design "De krantenkiosk", shared by web, app and print. Flat colours only. */
const INK = '#17355F';
const CREAM = '#FFF4DF';
const WHITE = '#FFFFFF';

export const kioskColors = {
  red: '#C4262A',
  green: '#2F7D6B',
  night: INK,
  yellow: '#F2B544',
  cream: CREAM,
} as const;

const svg = (viewBox: string, body: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attributes}>${body}</svg>`;
const rect = (x: number, y: number, width: number, height: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

const STRIPE = 80;
const AWNING = { straight: 76, height: 104 };
export const awningHeight = (width: number, stripes: number) =>
  (width / stripes / STRIPE) * AWNING.height;

/** A striped awning with a scalloped edge. Two stripes make a tile that repeats sideways. */
export const awningSvg = (stripes: number, color: string): string =>
  svg(
    `0 0 ${stripes * STRIPE} ${AWNING.height}`,
    Array.from({ length: stripes }, (_, at) =>
      path(
        // Each stripe runs a hair below the next one, or a thin line shows between them.
        `M${at * STRIPE} 0h${STRIPE + (at < stripes - 1 ? 0.5 : 0)}v${AWNING.straight}h${at < stripes - 1 ? -0.5 : 0}a40 28 0 0 1-${STRIPE} 0z`,
        at % 2 === 0 ? color : WHITE,
      ),
    ).join(''),
    ' preserveAspectRatio="none"',
  );

/** Where the papers in the rack have their picture, as parts of the drawing from 0 to 1. */
const KIOSK = { x: 40, y: 14, w: 420, h: 460 };
const paperX = (at: number) => 92 + at * 53.6;
export const kioskAspectRatio = KIOSK.w / KIOSK.h;
export const kioskPapers = Array.from({ length: 6 }, (_, at) => ({
  x: (paperX(at) + 4 - KIOSK.x) / KIOSK.w,
  y: (380 - KIOSK.y) / KIOSK.h,
  w: 40 / KIOSK.w,
  h: 34 / KIOSK.h,
}));

/** Keeps the kiosk. Always the same person, so nobody takes it for a portrait. */
const keeper =
  circle(60, 16, 11, '#E9E4DC') +
  circle(60, 36, 26, '#E9E4DC') +
  path('M18 90c0-22 18-30 42-30s42 8 42 30z', kioskColors.red) +
  rect(51, 50, 18, 16, '#F3C9A5') +
  circle(60, 40, 20, '#F3C9A5') +
  path('M40 36c4-14 36-14 40 0-10-5-30-5-40 0z', '#E9E4DC') +
  `<g fill="none" stroke="${INK}" stroke-width="2.5"><circle cx="52" cy="40" r="6"/><circle cx="68" cy="40" r="6"/><path d="M58 40h4M53 49q7 6 14 0"/></g>`;

/** The kiosk with papers in its rack. `body` has to differ from what it stands on. */
export function kioskSvg(body: string = kioskColors.green): string {
  const pictures = ['#F7B38D', '#F08FA0', '#BFD9E8', '#F2B544', '#F08FA0', '#F7B38D'];
  return svg(
    `${KIOSK.x} ${KIOSK.y} ${KIOSK.w} ${KIOSK.h}`,
    rect(70, 150, 360, 300, body) +
      rect(50, 444, 400, 30, INK) +
      path('M110 92h280l60 60H50z', body) +
      rect(236, 46, 28, 50, INK) +
      circle(250, 38, 20, '#FFD36B') +
      rect(104, 196, 292, 150, '#FFD36B') +
      `<g transform="translate(142 184) scale(1.8)">${keeper}</g>` +
      rect(84, 340, 332, 22, CREAM) +
      pictures
        .map(
          (picture, at) =>
            rect(paperX(at), 374, 48, 62, at % 2 === 0 ? WHITE : CREAM) +
            rect(paperX(at) + 4, 380, 40, 34, picture) +
            rect(paperX(at) + 4, 420, 30, 5, INK) +
            rect(paperX(at) + 4, 428, 20, 4, INK),
        )
        .join('') +
      Array.from({ length: 10 }, (_, at) =>
        path(
          `M${50 + at * 40} 150h40v28a20 14 0 0 1-40 0z`,
          at % 2 === 0 ? kioskColors.red : WHITE,
        ),
      ).join(''),
  );
}

const note = (color: string, mark: string, ink = WHITE) =>
  svg(
    '0 0 30 30',
    `${circle(15, 15, 15, color)}<path d="${mark}" fill="none" stroke="${ink}" stroke-width="4"/>`,
  );
/** In order, and something to look at. The words next to them say the same. */
export const goodSvg = note(kioskColors.green, 'M8 15l5 6 9-11');
/** The same on a green wall. */
export const goodLampSvg = note('#FFD36B', 'M8 15l5 6 9-11', INK);
export const lookSvg = note(kioskColors.red, 'M15 7v10M15 21v3');
