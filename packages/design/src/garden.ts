/** The drawings of design "De moestuin", shared by web, app and print. Flat colours only. */
const INK = '#17355F';
const CREAM = '#FFF4DF';
const WHITE = '#FFFFFF';
const RED = '#C4262A';
const GREEN = '#2F7D6B';
const LEAF = '#1F5A4C';
const LAMP = '#FFD36B';
const SKY = '#BFD9E8';
const PINK = '#F08FA0';
const SEED = '#F2B544';
const WOOD = '#8A4B2A';
const ROOT = '#B98A62';

export const gardenColors = {
  sky: SKY,
  grass: '#5C9A63',
  soil: '#4E2A1C',
  /** The lines between what is written in the soil. */
  furrow: '#7A5340',
  paper: CREAM,
  leaf: GREEN,
} as const;
const { grass, soil } = gardenColors;

const svg = (viewBox: string, body: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attributes}>${body}</svg>`;
const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const line = (d: string, stroke: string, width: number, attributes = '') =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"${attributes}/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const at = (x: number, y: number, body: string, scale = 1, turn = '') =>
  `<g transform="translate(${x} ${y}) scale(${scale})${turn}">${body}</g>`;
const mirrored = (body: string) => `<g transform="scale(-1 1)">${body}</g>`;
const ROUND = ' stroke-linecap="round"';

const leaf = (x: number, y: number, scale: number, angle: number) =>
  at(x, y, path('M0 0c10-26 40-34 62-22C50 2 24 12 0 0z', LEAF), scale, ` rotate(${angle})`);
const stem = (height: number, width = 11) => line(`M0 0V${-height}`, LEAF, width);

function head(petals: string, heart: string, seeds = SEED): string {
  const ring = Array.from(
    { length: 12 },
    (_, index) =>
      `<ellipse cx="0" cy="-58" rx="15" ry="32" fill="${petals}" transform="rotate(${index * 30})"/>`,
  ).join('');
  const grains = [
    [0, 0],
    [-16, -10],
    [16, -10],
    [-16, 12],
    [16, 12],
    [0, -22],
    [0, 22],
  ] as const;
  return ring + circle(0, 0, 40, heart) + grains.map(([x, y]) => circle(x, y, 3.5, seeds)).join('');
}

const roots = line(
  'M90 150v56M90 166q-30 10-38 46M90 166q30 10 38 46M90 190q-12 20-14 44M90 190q12 20 14 44',
  ROOT,
  5,
  ROUND,
);

/** All of them come out of the ground at y 150. */
const grown = {
  /** Nothing was chosen yet, but something lives. */
  sprout:
    at(90, 150, stem(46, 8) + leaf(0, -40, 0.9, -14) + mirrored(leaf(0, -40, 0.9, -14))) +
    line('M90 150v34M90 164q-12 6-16 20M90 164q12 6 16 20', ROOT, 4, ROUND),
  radish:
    at(
      90,
      150,
      stem(40, 8) +
        leaf(0, -20, 1.2, -30) +
        at(0, -20, leaf(0, 0, 1.2, -30)) +
        mirrored(leaf(0, -22, 1.2, -36)),
    ) +
    circle(90, 186, 36, RED) +
    path('M62 206c20 20 36 20 56 0-10 26-20 32-26 62-8-30-20-40-30-62z', WHITE),
  tomato:
    line('M90 150V-30', WOOD, 7) +
    line('M90 150C70 100 112 70 90 20S100-20 92-34', LEAF, 8) +
    (
      [
        [92, 110, false],
        [88, 70, true],
        [94, 30, false],
        [90, 0, true],
      ] as const
    )
      .map(([x, y, left]) => {
        const one = leaf(0, 0, 1.15, -14);
        return at(x, y, left ? mirrored(one) : one);
      })
      .join('') +
    (
      [
        [52, 112],
        [130, 62],
        [54, 30],
        [126, 138],
      ] as const
    )
      .map(
        ([x, y]) => circle(x, y, 19, RED) + path(`M${x - 10} ${y - 17}l10 6 10-6-4 9h-12z`, LEAF),
      )
      .join('') +
    roots,
  sunflower:
    at(
      90,
      150,
      stem(160) +
        leaf(0, -40, 1.5, -16) +
        mirrored(leaf(0, -66, 1.5, -16)) +
        at(0, -180, head(LAMP, soil)),
    ) + roots,
} as const;
export type Plant = keyof typeof grown;
export const plants = Object.keys(grown) as Plant[];

const PLANT = { top: -124, width: 180, height: 396, ground: 150 };
export const plantAspectRatio = PLANT.width / PLANT.height;
/** Which part of the height of a plant stands above the ground. */
export const plantAboveGround = (PLANT.ground - PLANT.top) / PLANT.height;
export const plantSvgs = Object.fromEntries(
  plants.map((name) => [name, svg(`0 ${PLANT.top} ${PLANT.width} ${PLANT.height}`, grown[name])]),
) as Record<Plant, string>;

/** The larger the plan, the larger the plant. Works for any number of plans. */
export function plantOf(codes: readonly string[], code: string | undefined): Plant {
  const place = code === undefined ? -1 : codes.indexOf(code);
  if (place < 0) return 'sprout';
  if (place === codes.length - 1) return 'sunflower';
  return place === 0 ? 'radish' : 'tomato';
}

/** The sunflower that is on the front of every packet. Cut off at its frame. */
const picture = (x: number, y: number, width: number, height: number) =>
  `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="-112 -100 224 206">${
    at(0, 110, stem(90) + leaf(0, -26, 1.3, -16) + mirrored(leaf(0, -40, 1.3, -16))) +
    at(0, -8, head(LAMP, soil), 0.95)
  }</svg>`;

export const packetAspectRatio = 260 / 350;
/** A packet of seeds. What is written on it stands below the picture, from 78 % down. */
export const packetSvg = svg(
  '0 0 260 350',
  rect(0, 0, 260, 350, CREAM) +
    rect(0, 0, 260, 44, GREEN) +
    line('M0 22h260', WHITE, 3, ' stroke-dasharray="9 8"') +
    rect(18, 62, 224, 206, SKY) +
    picture(18, 62, 224, 206),
);

/** Repeats sideways, with the grass right below it. */
export const fenceSvg = svg(
  '0 30 128 120',
  [6, 70].map((x) => path(`M${x} 150V60l20-24 20 24v90z`, WHITE)).join('') +
    rect(0, 90, 128, 14, WHITE),
  ' width="128" height="120"',
);

export const wormSvg = svg(
  '0 -14 90 30',
  line('M4 0q12-14 24 0t24 0 24 0', PINK, 11, ROUND) + circle(78, -3, 2, INK),
);

/** Three flowers in a field: the front of the voucher on A4. */
export const flowersSvg = svg(
  '0 0 682 440',
  rect(0, 0, 682, 440, SKY) +
    path('M0 360q170-50 341-20t341-10v110H0z', grass) +
    at(341, 400, stem(160, 16) + leaf(0, -50, 2.2, -16) + mirrored(leaf(0, -80, 2.2, -16))) +
    at(341, 176, head(LAMP, soil), 1.62) +
    at(110, 410, stem(120, 10) + leaf(0, -40, 1.3, -16) + at(0, -130, head(RED, INK), 0.72)) +
    at(
      572,
      410,
      stem(100, 10) + leaf(0, -30, 1.3, -16) + at(0, -120, head(WHITE, SEED, WOOD), 0.72),
    ),
);
