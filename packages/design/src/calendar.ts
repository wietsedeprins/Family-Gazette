/** The drawings of design "De scheurkalender", shared by web, app and print. Flat colours only. */
const NIGHT = '#17355F';
const RED = '#C4262A';
const WHITE = '#FFFFFF';
const CREAM = '#FFF4DF';
const STONE = '#C9CED6';

const svg = (viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${rx}"/>`;
const ring = (x: number) =>
  `<circle cx="${x}" cy="14" r="11" fill="${CREAM}"/>${rect(x - 3, -16, 6, 32, STONE, 3)}`;

const TOP = -20;
const HEIGHT = 456;
const part = (y: number) => (y - TOP) / HEIGHT;
export const calendarAspectRatio = 352 / HEIGHT;
/**
 * The middle of the three texts on a leaf, as parts of the height. The page or the screen writes
 * them itself: a drawing has no fonts of ours.
 */
export const calendarLines = { head: part(53), number: part(228), foot: part(358) } as const;

/** The pad on its two hooks, with an empty leaf. */
export const calendarSvg = svg(
  `-6 ${TOP} 352 ${HEIGHT}`,
  rect(0, 0, 340, 430, NIGHT, 14) +
    rect(14, 14, 312, 402, WHITE, 6) +
    `<path d="M14 90V20q0-6 6-6h300q6 0 6 6v70z" fill="${RED}"/>` +
    ring(90) +
    ring(250) +
    `<path d="M24 396h292" fill="none" stroke="${STONE}" stroke-width="3" stroke-dasharray="8 8"/>`,
);

export const leafAspectRatio = 72 / 86;
const binding = rect(0, 0, 72, 18, NIGHT, 3);
/** One day of the fourteen: still there, or torn off. */
export const leafSvgs = {
  whole: svg('0 0 72 86', binding + rect(0, 18, 72, 68, WHITE) + rect(0, 18, 72, 9, RED)),
  torn: svg(
    '0 0 72 86',
    `${binding}<path d="M0 18h72v10l-9 7-10-8-11 9-9-8-10 7-9-9-14 8z" fill="${STONE}"/>`,
  ),
} as const;

/** The edge of the paper that was torn from the pad. Repeats to the side. */
export const tornEdgeSvg = svg('0 0 20 10', `<path d="M0 10L10 0l10 10z" fill="${WHITE}"/>`);
