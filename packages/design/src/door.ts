/** The drawings of design "De voordeur", shared by web and print. Flat colours only. */
export const doorColors = {
  wall: '#B5483A',
  cream: '#FFF4DF',
  /** The frame of the door, and what lies deeper in it. */
  frame: '#1F5A4C',
  /** The mat, for which the page writes the word itself: a drawing has no fonts of ours. */
  mat: '#8A4B2A',
  /** What somebody still has to fill in. */
  missing: '#FFE48A',
} as const;

const GREEN = '#2F7D6B';
const LAMP = '#FFD36B';
const RED = '#C4262A';
const FOLD = '#A81E22';
const STONE = '#C9CED6';
const WHITE = '#FFFFFF';
const BRASS = '#B98A22';
const DARK = '#4E2A1C';
const { cream, frame, mat } = doorColors;

const svg = (viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${rx}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

/** A panel in the door, a little deeper than the wood around it. */
const panel = (x: number, y: number, w: number, h: number) =>
  rect(x, y, w, h, frame, 6) + rect(x + 8, y + 8, w - 16, h - 16, GREEN, 4);

export const doorAspectRatio = 398 / 608;
/** The middle of the mat, as a part of the height, for the word on it. */
export const doorMatMiddle = 588 / 608;

/** The front door with its mat. */
export const doorSvg = svg(
  '-34 0 398 608',
  rect(0, 0, 330, 560, cream) +
    rect(22, 22, 286, 528, frame) +
    rect(34, 34, 262, 516, GREEN) +
    path('M62 178V150a103 103 0 0 1 206 0v28z', cream) +
    path('M72 168V150a93 93 0 0 1 186 0v18z', LAMP) +
    `<path d="M165 57v111M99 84l66 84M231 84l-66 84" fill="none" stroke="${cream}" stroke-width="7"/>` +
    panel(62, 206, 206, 74) +
    rect(98, 300, 134, 38, LAMP, 6) +
    rect(110, 313, 112, 12, DARK, 4) +
    panel(62, 360, 92, 150) +
    panel(176, 360, 92, 150) +
    `<circle cx="165" cy="243" r="20" fill="none" stroke="${LAMP}" stroke-width="8"/>` +
    circle(165, 222, 9, LAMP) +
    circle(276, 320, 11, LAMP) +
    rect(-30, 550, 390, 18, STONE) +
    path('M-8 568h346l26 40H-34z', mat),
);

const CURTAIN = { h: 330, folds: 10 };
export const curtainsAspectRatio = (width: number) => (width + 32) / (CURTAIN.h + 22);

/** A wide window with the curtains closed and the light on. */
export function curtainsSvg(width: number): string {
  const { h, folds } = CURTAIN;
  const half = (from: number, to: number) => {
    const fold = (to - from) / folds;
    return Array.from({ length: folds }, (_, at) =>
      path(
        `M${from + at * fold} 40h${fold}v${h - 74}q${-fold / 2} 16${-fold} 0z`,
        at % 2 ? RED : FOLD,
      ),
    ).join('');
  };
  const pot = (x: number) =>
    rect(x, h - 44, 54, 44, GREEN, 4) +
    circle(x + 11, h - 54, 13, '#F08FA0') +
    circle(x + 43, h - 54, 13, '#F08FA0') +
    circle(x + 27, h - 68, 13, WHITE);
  return svg(
    `-16 0 ${width + 32} ${h + 22}`,
    rect(0, 0, width, h, cream) +
      rect(22, 22, width - 44, h - 44, LAMP) +
      half(34, width / 2 - 6) +
      half(width / 2 + 6, width - 34) +
      rect(10, 30, width - 20, 12, LAMP, 6) +
      circle(10, 36, 12, LAMP) +
      circle(width - 10, 36, 12, LAMP) +
      rect(-14, h, width + 28, 20, STONE) +
      pot(width * 0.11) +
      pot(width * 0.89 - 54),
  );
}

/** A doorbell in a brass ring. The button of the one that was pressed is red. */
export const bellSvgs = {
  on: svg(
    '0 0 44 44',
    circle(22, 22, 21, BRASS) + circle(22, 22, 16, cream) + circle(22, 22, 10, RED),
  ),
  off: svg(
    '0 0 44 44',
    circle(22, 22, 21, BRASS) + circle(22, 22, 16, cream) + circle(22, 22, 10, WHITE),
  ),
} as const;

/** A few darker bricks. Repeats in both directions. */
export const bricksSvg = svg(
  '0 0 480 352',
  [
    [20, 20],
    [300, 64],
    [140, 152],
    [400, 196],
    [60, 284],
    [260, 328],
  ]
    .map(([x = 0, y = 0]) => rect(x, y, 46, 6, '#A13F32'))
    .join(''),
);

/** The string and the nail from which the house rules hang. */
export const nailSvg = svg(
  '0 0 100 54',
  `<path d="M14 54L50 12 86 54" fill="none" stroke="${LAMP}" stroke-width="4"/>` +
    circle(50, 12, 9, LAMP),
);
