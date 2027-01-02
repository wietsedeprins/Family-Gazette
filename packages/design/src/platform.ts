/** The drawings of design "Het perron", shared by web, app and print. Flat colours only. */
const INK = '#17355F';
const CREAM = '#FFF4DF';
const WHITE = '#FFFFFF';
const RED = '#C4262A';
const GREEN = '#2F7D6B';
const LAMP = '#FFD36B';
const SKY = '#BFD9E8';
const PINK = '#F08FA0';
const BRICK = '#B5483A';
const STEEL = '#C9CED6';

export const platformColors = {
  hill: '#8FB8A6',
  sleeper: '#8A4B2A',
  ground: CREAM,
  /** Behind the word for a parcel that is on its way. */
  away: '#A9D6C4',
} as const;

const svg = (viewBox: string, body: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attributes}>${body}</svg>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${rx ? ` rx="${rx}"` : ''}/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const line = (d: string, stroke: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
const circle = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const at = (x: number, y: number, scale: number, body: string) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;

/** What a family looks at through the windows. Each is 120 by 90. */
const views = [
  // A cake with three candles.
  rect(0, 0, 120, 90, PINK) +
    rect(0, 70, 120, 20, INK) +
    rect(28, 46, 64, 26, CREAM) +
    rect(38, 30, 44, 18, WHITE) +
    path('M28 46h64v6q-5 7-11 0-5 7-11 0-5 7-11 0-5 7-11 0-5 7-11 0-5 7-9 0z', RED) +
    [47, 58, 69].map((x) => rect(x, 16, 4, 14, INK) + circle(x + 2, 12, 3.5, LAMP)).join(''),
  // A dog.
  rect(0, 0, 120, 90, '#F2B544') +
    path('M30 90c0-24 12-34 30-34s30 10 30 34z', CREAM) +
    rect(38, 20, 44, 46, CREAM, 20) +
    path(
      'M40 24c-16 0-18 18-14 32 10 0 14-10 14-32zM80 24c16 0 18 18 14 32-10 0-14-10-14-32z',
      BRICK,
    ) +
    circle(52, 40, 3, INK) +
    circle(68, 40, 3, INK) +
    path('M54 49h12l-6 7z', INK) +
    rect(44, 64, 32, 6, RED, 3),
  // Tulips.
  rect(0, 0, 120, 90, SKY) +
    path('M0 58c30-16 80-16 120 0v32H0z', GREEN) +
    [RED, LAMP, PINK, RED]
      .map((flower, index) => {
        const x = 20 + index * 24;
        return (
          line(`M${x} 84V58`, CREAM, 3) +
          path(`M${x - 8} 44l5 5 3-7 3 7 5-5v10a8 8 0 0 1-16 0z`, flower)
        );
      })
      .join(''),
  // A parasol by the sea.
  rect(0, 0, 120, 90, '#F9C08E') +
    circle(88, 26, 11, LAMP) +
    rect(0, 42, 120, 22, '#3A5C93') +
    rect(0, 62, 120, 28, CREAM) +
    line('M36 84L46 40', INK, 3) +
    path('M18 50a30 26 0 0 1 56 8z', RED) +
    path('M34 53a30 26 0 0 1 14-21 26 26 0 0 1 10 23z', WHITE),
  // A bicycle.
  rect(0, 0, 120, 90, platformColors.hill) +
    rect(0, 70, 120, 20, GREEN) +
    line(
      'M17 58a17 17 0 1 0 34 0a17 17 0 1 0-34 0M71 58a17 17 0 1 0 34 0a17 17 0 1 0-34 0',
      INK,
      4,
    ) +
    line('M34 58L50 32H78L60 58H34M50 32L60 58M88 58L76 24h10', RED, 4.5) +
    line('M43 30h14', INK, 5),
] as const;

/** Drives the train. Always the same person, so nobody takes them for a portrait. */
const driver =
  path('M18 90c0-22 18-30 42-30s42 8 42 30z', INK) +
  rect(51, 50, 18, 16, '#B97F57') +
  circle(60, 40, 20, '#B97F57') +
  path('M39 38c-2-24 44-24 42 0-4-8-10-10-21-10s-17 2-21 10z', '#221A18') +
  circle(53, 41, 2.4, INK) +
  circle(67, 41, 2.4, INK) +
  line('M53 49q7 6 14 0', INK, 2.5);

const wheel = (x: number) => circle(x, 100, 13, INK) + circle(x, 100, 5, CREAM);
/** A picture that is cut off at its frame, which an SVG inside an SVG does by itself. */
const framed = (x: number, y: number, w: number, h: number, viewBox: string, body: string) =>
  `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice">${body}</svg>`;

const WAGON = 176;
const TRAIN = { engine: 190, top: 14, height: 99 };
const widthOf = (wagons: number) => wagons * WAGON + TRAIN.engine;

function train(wagons: number, first: number): string {
  const view = (index: number) => views[index % views.length] ?? '';
  const engine = wagons * WAGON;
  return (
    Array.from({ length: wagons }, (_, index) => {
      const x = index * WAGON;
      const window = (left: number, picture: string) =>
        rect(x + left, 32, 62, 32, CREAM) + framed(x + left + 3, 35, 56, 26, '0 0 120 90', picture);
      return (
        rect(x, 22, 164, 74, GREEN, 8) +
        rect(x, 70, 164, 10, CREAM) +
        window(12, view(first + index * 2)) +
        window(90, view(first + index * 2 + 1)) +
        wheel(x + 34) +
        wheel(x + 130) +
        rect(x + 162, 84, 18, 6, INK)
      );
    }).join('') +
    path(`M${engine} 14h120c34 0 62 34 66 68v14H${engine}z`, RED) +
    path(`M${engine + 96} 24h22c20 0 36 18 42 34h-64z`, SKY) +
    rect(engine + 14, 26, 64, 34, CREAM) +
    framed(engine + 20, 28, 52, 32, '30 10 60 60', driver) +
    rect(engine, 70, 184, 10, CREAM) +
    circle(engine + 172, 84, 6, LAMP) +
    wheel(engine + 34) +
    wheel(engine + 130)
  );
}

export const trainAspectRatio = (wagons: number) => widthOf(wagons) / TRAIN.height;
/** The train that carries the gazette, with its nose to the right. Its wheels touch the bottom. */
export const trainSvg = (wagons = 2, first = 0): string =>
  svg(`0 ${TRAIN.top} ${widthOf(wagons)} ${TRAIN.height}`, train(wagons, first));

/** Repeats sideways below the wheels. */
const TRACK = { w: 44, h: 16 };
export const trackSvg = svg(
  `0 0 ${TRACK.w} ${TRACK.h}`,
  rect(0, 0, TRACK.w, 6, INK) + rect(8, 6, 22, 10, platformColors.sleeper),
  ` width="${TRACK.w}" height="${TRACK.h}"`,
);
/** The same track from above, between the signs of a list. Repeats downwards. */
export const trackDownSvg = svg(
  '0 0 22 20',
  rect(0, 0, 5, 20, INK) + rect(17, 0, 5, 20, INK) + rect(5, 0, 12, 8, platformColors.sleeper),
  ' width="22" height="20"',
);

const HILLS = 'q160-70 330-10t330-20 300 0 320-10';
export const hillsSvg = svg(
  '0 -40 1280 150',
  path(`M0 110V54${HILLS}V110z`, platformColors.hill),
  ' preserveAspectRatio="none"',
);

/** Behind the gazette, where the gazette is, and still to come. */
export const signStates = ['passed', 'here', 'ahead'] as const;
export type SignState = (typeof signStates)[number];

const disc = (state: SignState) =>
  circle(31, 31, 31, INK) +
  circle(31, 31, 26, { passed: GREEN, here: LAMP, ahead: WHITE }[state]) +
  (state === 'passed'
    ? line('M20 31l8 10 15-19', WHITE, 5)
    : circle(31, 31, 9, state === 'here' ? RED : STEEL));

/** The words next to a sign say the same. */
export const signDiscSvgs = Object.fromEntries(
  signStates.map((state) => [state, svg('0 0 62 62', disc(state))]),
) as Record<SignState, string>;
export const poleAspectRatio = 62 / 167;
export const signPoleSvgs = Object.fromEntries(
  signStates.map((state) => [state, svg('0 0 62 167', rect(27, 31, 8, 136, INK) + disc(state))]),
) as Record<SignState, string>;

/** The landscape at the foot of the address sheet. It runs `bleed` further on three sides. */
export const departureSvg = (bleed = 0): string =>
  svg(
    `${-bleed} 0 ${794 + 2 * bleed} ${400 + bleed}`,
    circle(650, 70, 52, LAMP) +
      path(`M${-bleed} 290V180H0q120-90 260-30t260-30 274-10h${bleed}V290z`, platformColors.hill) +
      rect(-bleed, 290, 794 + 2 * bleed, 110 + bleed, CREAM) +
      at(675, 124, 0.95, rect(27, 31, 8, 160, INK) + disc('ahead')) +
      at(60, 170, 1.1, train(2, 0)) +
      rect(-bleed, 296, 794 + 2 * bleed, 6, INK) +
      Array.from({ length: 20 }, (_, index) =>
        rect(8 + (index - 1) * TRACK.w, 302, 22, 10, platformColors.sleeper),
      ).join(''),
  );
