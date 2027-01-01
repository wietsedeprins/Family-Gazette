/**
 * The two facades of design "Over de straat", shared by web, app and print. Everyone in a family
 * leans out of a window, and a light is on for what is new. Flat colours only.
 */
const FRAME = '#FFF4DF';
const LIT = '#FFD36B';
const DARK = '#2A4A7A';
const INK = '#17355F';
/** The same for everyone: nobody chose how they are drawn. Hair, hat and sweater tell them apart. */
const SKIN = '#D9A27A';

const svg = (viewBox: string, body: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attributes}>${body}</svg>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;

const fringe = 'M39 38c-2-24 44-24 42 0-4-8-10-10-21-10s-17 2-21 10z';
/** What is behind the head, and what is on top of it. */
const heads: readonly (readonly [behind: string, onTop: string])[] = [
  // Short hair.
  ['', path(fringe, '#3B2A22')],
  // Long hair.
  [
    path('M36 74V36a24 24 0 0 1 48 0v38z', '#8A5A2B'),
    path('M40 38c2-18 38-18 40 0-12-2-22-6-26-10-2 5-8 9-14 10z', '#8A5A2B'),
  ],
  // A bun.
  [
    circle(60, 15, 11, '#E9E4DC') + circle(60, 36, 26, '#E9E4DC'),
    path('M40 36c4-14 36-14 40 0-10-5-30-5-40 0z', '#E9E4DC'),
  ],
  // Two tails.
  [
    circle(35, 36, 10, '#221A18') + circle(85, 36, 10, '#221A18'),
    path('M39 38c0-26 42-26 42 0-12-8-30-8-42 0z', '#221A18'),
  ],
  // Curls.
  [
    [
      [40, 30],
      [48, 20],
      [60, 16],
      [72, 20],
      [80, 30],
    ]
      .map(([x = 0, y = 0]) => circle(x, y, 11, '#B5483A'))
      .join(''),
    path(fringe, '#B5483A'),
  ],
  // A flat cap.
  [
    path('M38 46V32h44v14z', '#8E97A6'),
    path('M36 33c0-22 48-22 48 0l10 5H36z', '#D9603F') + path('M60 33h34v5H60z', '#8E2F22'),
  ],
  // A woolly hat.
  ['', circle(60, 12, 7, FRAME) + path('M38 32c0-24 44-24 44 0z', '#C4262A') + bar(36, 29, 48, 8)],
  // A sun hat.
  [
    path('M37 62V34h46v28z', '#E5A04A'),
    path('M42 30c0-22 36-22 36 0z', FRAME) +
      `<ellipse cx="60" cy="30" rx="34" ry="6" fill="${FRAME}"/>` +
      path('M42 24h36v5H42z', '#2F7D6B'),
  ],
];
const sweaters = ['#C4262A', '#2F7D6B', '#F08FA0', '#8FB8A6', '#BFD9E8', '#D9603F'] as const;

function bar(x: number, y: number, width: number, height: number): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="4" fill="${FRAME}"/>`;
}

function person(index: number): string {
  const [behind, onTop] = heads[index % heads.length] ?? ['', ''];
  const sweater = sweaters[Math.floor(index / heads.length) % sweaters.length] ?? sweaters[0];
  return (
    behind +
    path('M18 92c0-24 18-32 42-32s42 8 42 32z', sweater) +
    path('M51 50h18v14a9 6 0 0 1-18 0z', SKIN) +
    circle(60, 40, 20, SKIN) +
    onTop +
    circle(53, 42, 2.4, INK) +
    circle(67, 42, 2.4, INK) +
    `<path d="M53 50q7 6 14 0" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`
  );
}

export const neighbourCount = heads.length * sweaters.length;
export const neighbourAspectRatio = 126 / 120;

/** Someone in an open window. The light is on when they said something new. */
export const neighbourSvg = (index: number, lit: boolean): string =>
  svg(
    '0 0 126 120',
    `<path d="M7 0h112v110H7z" fill="${FRAME}"/><path d="M15 8h96v102H15z" fill="${lit ? LIT : DARK}"/>` +
      `<g transform="translate(5.4 20) scale(.96)">${person(index)}</g>` +
      `<path d="M0 108h126v10H0z" fill="${FRAME}"/>` +
      `<ellipse cx="38" cy="108" rx="8" ry="6" fill="${SKIN}"/><ellipse cx="88" cy="108" rx="8" ry="6" fill="${SKIN}"/>`,
  );

/** Nobody is there, or nobody has anything to say any more. */
export const closedWindowSvg = svg(
  '0 0 126 120',
  `<path d="M7 0h112v110H7zM0 108h126v10H0z" fill="${FRAME}"/><path d="M15 8h96v100H15z" fill="${DARK}"/>` +
    `<path d="M63 8v100M15 46h96" stroke="${FRAME}" stroke-width="7"/>`,
);

/** The same person always looks out of the same window. */
export function neighbourIndex(userId: string): number {
  let sum = 7;
  for (const sign of userId) sum = (sum * 33 + sign.charCodeAt(0)) % 1_000_003;
  return sum % neighbourCount;
}

const attic = (lit: boolean) =>
  `<path d="M83 88h34v48H83zM78 136h44v7H78z" fill="${FRAME}"/><path d="M87 92h26v40H87z" fill="${lit ? LIT : DARK}"/>` +
  `<path d="M100 92v40M87 108h26" stroke="${FRAME}" stroke-width="4"/>`;

/** The tops of the two houses. Their walls go on below, in the colours `brick` and `door`. */
export const gableSvgs = {
  brick: svg(
    '0 0 200 200',
    path('M0 200V130v-30h20V70h20V40h20V10h80v30h20v30h20v30h20v100z', '#A13F32') + attic(true),
  ),
  door: svg(
    '0 0 200 200',
    path('M0 200V130c36 0 40-54 48-84S76 10 100 10s44 6 52 36 12 84 48 84v70z', '#2F7D6B') +
      attic(false),
  ),
} as const;

const COBBLE = { width: 46, height: 26 };
const street = '#8FA3C2';
const stone = (x: number, y: number) => `M${x + 4} ${y + 13}a19 10.5 0 1 0 38 0a19 10.5 0 1 0-38 0`;

/** The street between the houses. Repeats in both directions. */
export const cobblesSvg = svg(
  `0 0 ${COBBLE.width} ${COBBLE.height}`,
  path(`M0 0h46v26H0z`, street) + path(stone(0, 0), '#A9B9D2'),
);

/** The same as one drawing, for an app or a page that cannot repeat a small one. */
export function pavedSvg(columns: number, rows: number): string {
  const [width, height] = [columns * COBBLE.width, rows * COBBLE.height];
  const stones = Array.from({ length: columns * rows }, (_, index) =>
    stone((index % columns) * COBBLE.width, Math.floor(index / columns) * COBBLE.height),
  );
  return svg(
    `0 0 ${width} ${height}`,
    path(`M0 0h${width}v${height}H0z`, street) + path(stones.join(''), '#A9B9D2'),
    ' preserveAspectRatio="xMinYMin slice"',
  );
}
