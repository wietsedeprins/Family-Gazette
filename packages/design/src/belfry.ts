import { houseSvgs } from './houses.js';

/** The drawings of design "De beiaard", shared by app and print. Flat colours only. */
export const belfryColors = {
  wall: '#D99A4E',
  shade: '#B9793A',
  ledge: '#FFF4DF',
  arch: '#0F2545',
  /** Of a switch that is off, against the wall. */
  off: '#7A5A33',
} as const;

const NIGHT = '#17355F';
const SLATE = '#3A5C93';
const WOOD = '#4E2A1C';
const LAMP = '#FFD36B';
const gold = { light: '#E0A72E', dark: '#B98112' };
const silent = { light: '#B7BECB', dark: '#9AA3B2' };

const svg = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`;
const rect = (x: number, y: number, width: number, height: number, fill: string, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" rx="${rx}"/>`;
const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const at = (x: number, y: number, scale: number, body: string) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;

/** Hangs from its beam at 0, 0. One that rings swings, with lines beside it. */
function bell(rings: boolean): string {
  const { light, dark } = rings ? gold : silent;
  const body =
    path('M-10 8h20v10h-20z', WOOD) +
    path('M-20 16q20-12 40 0 6 34 10 52 4 16 18 26H-48q14-10 18-26 4-18 10-52z', light) +
    path('M4 11q12 1 16 5 6 34 10 52 4 16 18 26H22Q10 60 4 11z', dark) +
    rect(-50, 92, 100, 9, light, 4) +
    `<circle cx="0" cy="106" r="9" fill="${WOOD}"/>`;
  return (
    rect(-64, -8, 128, 16, WOOD, 3) +
    (rings
      ? `<g transform="rotate(-17)">${body}</g>` +
        `<path d="M62 34q16 20 10 46M78 24q22 30 12 66M-72 50q-10 18-4 34" fill="none" stroke="${LAMP}" stroke-width="5" stroke-linecap="round"/>`
      : body)
  );
}

const arch = (x: number, y: number, width: number, height: number) =>
  path(
    `M${x} ${y + height}v-${height - width / 2}a${width / 2} ${width / 2} 0 0 1 ${width} 0v${height - width / 2}z`,
    belfryColors.arch,
  );

const openingSvg = (rings: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 0 118 112">${arch(4, 2, 92, 110)}${at(50, 26, 0.66, bell(rings))}</svg>`;
export const bellArchAspectRatio = 118 / 112;
/** One opening of the belfry: a bell that rings, or one that hangs still. */
export const bellArchSvgs = { on: openingSvg(true), off: openingSvg(false) };

const TOWER = { width: 240, top: 152 };
const towerHeight = (floors: number, storey: number) => TOWER.top + floors * storey + 20;
export const belfryAspectRatio = (floors: number, storey: number) =>
  TOWER.width / towerHeight(floors, storey);

/** Where the opening of a floor is, as parts of the drawing: for words next to a bell. */
export const belfryFloor = (floor: number, floors: number, storey: number): number =>
  (TOWER.top + floor * storey) / towerHeight(floors, storey);

function tower(floors: number, storey: number, ringing = floors): string {
  const body = floors * storey + 32;
  return (
    path('M120 -6l10 20h-20z', LAMP) +
    rect(116, 8, 8, 40, NIGHT) +
    path('M60 130L120 34l60 96z', SLATE) +
    path('M120 34l60 96h-60z', NIGHT) +
    rect(40, 126, 160, 16, belfryColors.ledge) +
    [22, 190].map((x) => path(`M${x} 142v-44l14-20 14 20v44z`, SLATE)).join('') +
    rect(24, 140, 192, body, belfryColors.wall) +
    rect(168, 140, 48, body, belfryColors.shade) +
    Array.from({ length: floors }, (_, floor) => {
      const y = TOWER.top + floor * storey;
      return (
        arch(60, y, 120, storey - 26) +
        at(120, y + 34, 0.78, bell(floor < ringing)) +
        rect(14, y + storey - 22, 212, 12, belfryColors.ledge)
      );
    }).join('')
  );
}

/**
 * A tower with a bell on every floor, of which the first ones ring. A storey is at least 148 high,
 * or a bell touches the floor.
 */
export const belfrySvg = (floors: number, storey: number, ringing = floors): string =>
  svg(TOWER.width, towerHeight(floors, storey), tower(floors, storey, ringing));

/** Houses next to each other along the bottom, each half as large as on a street of its own. */
function roofs(width: number, y: number): string {
  const step = 82;
  return Array.from({ length: Math.ceil(width / step) }, (_, index) => {
    const body = (houseSvgs[(index * 5 + 1) % houseSvgs.length] ?? '').replace(
      /<\/?svg[^>]*>/g,
      '',
    );
    return at(index * step - 4, y + (index % 3) * 10, 0.5, body);
  }).join('');
}

const SCENE = { width: 390, height: 500 };
export const belfrySceneAspectRatio = SCENE.width / SCENE.height;
/** The belfry above the roofs of the town, for the question whether it may ring. */
export const belfrySceneSvg = svg(
  SCENE.width,
  SCENE.height,
  `<circle cx="310" cy="110" r="42" fill="${LAMP}"/>` +
    at(75, 24, 1, tower(2, 150)) +
    roofs(SCENE.width, 372),
);
