import { expect, it } from 'vitest';
import {
  belfryColors,
  belfrySceneSvg,
  belfrySvg,
  bellArchSvgs,
  bellSvgs,
  bricksSvg,
  curtainsSvg,
  doorColors,
  doorSvg,
  nailSvg,
  bakeryColors,
  cakeIcings,
  cakeSvg,
  candlesFor,
  cookieTinSvg,
  loafCutSvg,
  bathsSvg,
  cropCornerSvg,
  cropShapeSvg,
  dryingLineSvg,
  enlargerSvg,
  turnSvg,
  airmailSvg,
  awningSvg,
  basketSvg,
  closedWindowSvg,
  cobblesSvg,
  colors,
  departureSvg,
  fenceSvg,
  flowersSvg,
  gableSvgs,
  gardenColors,
  goodSvg,
  hillsSvg,
  houseIndex,
  houseSvgs,
  keyColors,
  keyShapes,
  keySvg,
  kioskColors,
  kioskPapers,
  kioskSvg,
  lookSvg,
  neighbourCount,
  neighbourIndex,
  neighbourSvg,
  packetSvg,
  pavedSvg,
  pegSvg,
  plantOf,
  plants,
  plantSvgs,
  platformColors,
  plotSvg,
  postmarkSvg,
  roadColor,
  roofSvg,
  ropeSvg,
  screwHoleSvg,
  screwSvg,
  signColors,
  signDiscSvgs,
  signPoleSvgs,
  stampSvg,
  streetSvg,
  textPairs,
  trackDownSvg,
  trackSvg,
  trainAspectRatio,
  trainSvg,
  windowState,
  windowSvgs,
  wormSvg,
  stringSvg,
  wallColors,
  type Wallpaper,
  wallpapers,
  wallpaperSvg,
} from './index.js';

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

it.each(textPairs)('%s on %s is readable (WCAG AA)', (foreground, background) =>
  expect(contrast(colors[foreground], colors[background])).toBeGreaterThanOrEqual(4.5),
);

it('has readable signs, and a readable road below them', () => {
  for (const { plate, ink } of Object.values(signColors)) {
    expect(contrast(ink, plate)).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(colors.night, roadColor)).toBeGreaterThanOrEqual(4.5);
});

const neighbours = Array.from({ length: neighbourCount }, (_, index) => neighbourSvg(index, true));

it.each([
  ['street', streetSvg],
  ['stamp', stampSvg],
  ['postmark', postmarkSvg],
  ['airmail edging', airmailSvg],
  ['houses', houseSvgs.join('')],
  ['empty plot', plotSvg],
  ['roof', roofSvg],
  ['washing line', ropeSvg + pegSvg + basketSvg],
  ['neighbours', neighbours.join('') + closedWindowSvg],
  ['facing houses', Object.values(gableSvgs).join('') + cobblesSvg + pavedSvg(3, 2)],
  ['screws of a sign', screwSvg + screwHoleSvg],
  ['kiosk', kioskSvg() + awningSvg(4, kioskColors.red) + goodSvg + lookSvg],
  [
    'darkroom',
    dryingLineSvg +
      enlargerSvg +
      bathsSvg +
      cropCornerSvg +
      turnSvg('left', '#17355F') +
      cropShapeSvg('free', '#17355F'),
  ],
  [
    'wall of photos',
    (Object.keys(wallpapers) as Wallpaper[]).map((paper) => wallpaperSvg(paper, 4)).join('') +
      stringSvg,
  ],
  ['platform', departureSvg(12) + hillsSvg + trackSvg + trackDownSvg],
  ['signs of the platform', Object.values({ ...signDiscSvgs, ...signPoleSvgs }).join('')],
  ['bakery', cakeIcings.map((icing) => cakeSvg(8, icing)).join('') + cookieTinSvg + loafCutSvg],
  ['garden', Object.values(plantSvgs).join('') + packetSvg + fenceSvg + flowersSvg + wormSvg],
  [
    'front door',
    doorSvg + curtainsSvg(780) + bricksSvg + nailSvg + Object.values(bellSvgs).join(''),
  ],
  ['belfry', belfrySvg(3, 186) + belfrySceneSvg + Object.values(bellArchSvgs).join('')],
  ['windows', Object.values(windowSvgs).join('')],
])('keeps the %s printable: no gradients, filters or embedded images', (_name, drawing) => {
  expect(drawing).not.toMatch(/Gradient|filter|<image|data:/);
});

it('has words that are readable on the wall of the belfry, and a switch that shows', () => {
  expect(contrast(colors.night, belfryColors.wall)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(belfryColors.ledge, belfryColors.off)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colors.night, belfryColors.ledge)).toBeGreaterThanOrEqual(4.5);
});

it('has 18 different houses and keeps giving someone the same one', () => {
  expect(new Set(houseSvgs).size).toBe(18);
  const id = '4c5c8218-e6d1-4107-b303-b59fdc0ba050';
  expect(houseIndex(id)).toBe(houseIndex(id));
  const ids = Array.from({ length: 200 }, () => crypto.randomUUID());
  expect(new Set(ids.map(houseIndex)).size).toBeGreaterThan(12);
});

it('has 48 different neighbours and keeps giving someone the same window', () => {
  expect(new Set(neighbours).size).toBe(48);
  expect(neighbourSvg(3, false)).not.toBe(neighbourSvg(3, true));
  const ids = Array.from({ length: 400 }, () => crypto.randomUUID());
  expect(ids.map(neighbourIndex)).toEqual(ids.map(neighbourIndex));
  expect(new Set(ids.map(neighbourIndex)).size).toBeGreaterThan(40);
});

it.each([
  [0, false, 'dark'],
  [0, true, 'waiting'],
  [1, true, 'one'],
  [2, false, 'two'],
  [7, false, 'three'],
] as const)('shows %i families (waiting: %s) as a %s window', (families, waiting, state) =>
  expect(windowState(families, waiting)).toBe(state),
);

it('puts one figure per family behind the window', () => {
  const figures = (drawing: string) => drawing.match(/<circle/g)?.length ?? 0;
  expect(Object.values(windowSvgs).map(figures)).toEqual([0, 0, 1, 2, 3]);
});

it('leaves room in the rack of the kiosk for six pictures', () => {
  expect(kioskPapers).toHaveLength(6);
  kioskPapers.forEach(({ x, y, w, h }, at) => {
    expect(x).toBeGreaterThan(at === 0 ? 0 : (kioskPapers[at - 1]?.x ?? 0) + w);
    expect(Math.max(x + w, y + h)).toBeLessThan(1);
  });
});

it('makes the train longer with every wagon, and shows other pictures in it', () => {
  const windows = (drawing: string) => drawing.match(/<svg x=/g)?.length ?? 0;
  expect([1, 2, 3].map((wagons) => windows(trainSvg(wagons)))).toEqual([3, 5, 7]);
  expect(trainAspectRatio(3)).toBeGreaterThan(trainAspectRatio(2));
  expect(trainSvg(1, 1)).not.toBe(trainSvg(1, 0));
});

it('tells the signs of the platform apart without their colour', () => {
  const marks = Object.values(signDiscSvgs).map((drawing) => drawing.match(/stroke/g)?.length);
  expect(marks[0]).toBeGreaterThan(0);
  expect(new Set(Object.values(signDiscSvgs)).size).toBe(3);
  for (const ground of [platformColors.ground, platformColors.away]) {
    expect(contrast(colors.night, ground)).toBeGreaterThanOrEqual(4.5);
  }
});

it('grows a larger plant for a larger plan', () => {
  const codes = ['small', 'middle', 'next', 'large'];
  expect(codes.map((code) => plantOf(codes, code))).toEqual([
    'radish',
    'tomato',
    'tomato',
    'sunflower',
  ]);
  expect(plantOf(codes, undefined)).toBe('sprout');
  expect(plantOf(codes, 'not sold any more')).toBe('sprout');
  expect(new Set(Object.values(plantSvgs)).size).toBe(plants.length);
});

it('can be read on every ground of the garden', () => {
  const { sky, soil, grass, paper } = gardenColors;
  const pairs = [
    [colors.night, sky],
    [colors.night, paper],
    [colors.paper, soil],
    [colors.lamp, soil],
    [colors.night, colors.lamp],
  ] as const;
  for (const [ink, ground] of pairs) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
  // Only large letters stand on the grass.
  expect(contrast(colors.paper, grass)).toBeGreaterThanOrEqual(3);
});

it('gives every key a shape of its own, and can be read on every tag', () => {
  expect(new Set(keyShapes.map((shape) => keySvg(shape))).size).toBe(3);
  expect(keySvg('round', 'silver')).not.toBe(keySvg('round'));
  const { cabinet, tag, urgent } = keyColors;
  const pairs = [
    [colors.night, tag],
    [colors.night, urgent],
    [colors.night, colors.dawn],
    [colors.night, colors.lamp],
    [colors.paper, cabinet],
    [colors.lamp, cabinet],
  ] as const;
  for (const [ink, ground] of pairs) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
});

it('puts a candle on the cake for every year, until it is full', () => {
  const flames = (drawing: string) => drawing.match(/#DD5A24/g)?.length ?? 0;
  expect([1, 6, 88, null].map((age) => flames(cakeSvg(candlesFor(age))))).toEqual([1, 6, 8, 6]);
});

it('can be read on the counter and on the bread of the bakery', () => {
  expect(contrast(colors.paper, bakeryColors.counter)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colors.night, bakeryColors.crust)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colors.night, bakeryColors.cream)).toBeGreaterThanOrEqual(4.5);
});

it('can be read on the wall, the mat and the signs of the front door', () => {
  const { wall, cream, mat, missing } = doorColors;
  const pairs = [
    [colors.paper, wall],
    [cream, mat],
    [colors.night, cream],
    [colors.night, missing],
  ] as const;
  for (const [ink, ground] of pairs) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
});

it('can be read on the wall behind the tear-off calendar', () => {
  const pairs = [
    [colors.night, colors.dawn],
    [colors.night, colors.apricot],
    [colors.mailbox, colors.paper],
    [colors.paper, colors.mailbox],
  ] as const;
  for (const [ink, ground] of pairs) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
});

it('can be read on both stripes of every wallpaper, on the panelling and on the skirting', () => {
  const { panel, skirting } = wallColors;
  const pairs = [
    ...Object.values(wallpapers).flatMap(({ words, light, dark }) => [
      [words, light] as const,
      [words, dark] as const,
    ]),
    [colors.night, panel] as const,
    [colors.paper, skirting] as const,
  ];
  for (const [ink, ground] of pairs) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(4.5);
});
