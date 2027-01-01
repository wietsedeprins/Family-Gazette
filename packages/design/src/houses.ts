/**
 * The houses of design "De straat", shared by web, app and print. Every recipient lives in one of
 * them. Flat colours only, like the street itself.
 */
const FRAME = '#FFF4DF';
const LIT = '#FFD36B';
const DARK = '#2A4A7A';

export const houseAspectRatio = 170 / 262;

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 262">${body}</svg>`;

const gables = {
  stepped: 'M10 260V80v-17.5h15v-17.5h15v-17.5h15v-17.5h60v17.5h15v17.5h15v17.5h15v17.5V260z',
  bell: 'M10 260V80c27 0 30-31.5 36-49S67 10 85 10s33 3.5 39 21 9 49 36 49V260z',
  pointed: 'M10 260V80L85 10 160 80V260z',
};

/** Wall, and a door that stands out against it. */
const paints = [
  ['#B5483A', '#17355F'],
  ['#F2B544', '#B5483A'],
  ['#2F7D6B', '#F2B544'],
  ['#F08FA0', '#17355F'],
  ['#3A5C93', '#F2B544'],
  ['#D9603F', '#2F7D6B'],
] as const;

function pane(x: number, y: number, width: number, height: number, lit: boolean): string {
  return (
    `<path d="M${x - 4} ${y - 4}h${width + 8}v${height + 8}h-${width + 8}zM${x - 9} ${y + height + 4}h${width + 18}v7h-${width + 18}z" fill="${FRAME}"/>` +
    `<path d="M${x} ${y}h${width}v${height}h-${width}z" fill="${lit ? LIT : DARK}"/>` +
    `<path d="M${x + width / 2} ${y}v${height}M${x} ${y + Math.round(height * 0.4)}h${width}" stroke="${FRAME}" stroke-width="4"/>`
  );
}

function house(gable: string, wall: string, door: string, seed: number): string {
  const windows = [0, 1, 2, 3, 4, 5].map((index) =>
    pane(22 + (index % 3) * 50, index < 3 ? 94 : 152, 26, 38, (index + seed) % 3 !== 1),
  );
  return svg(
    `<path d="${gable}" fill="${wall}"/>${windows.join('')}` +
      `<path d="M22 260v-47a21 21 0 0 1 42 0v47z" fill="${FRAME}"/>` +
      `<path d="M28 260v-47a15 15 0 0 1 30 0v47z" fill="${door}"/><circle cx="50" cy="234" r="3.5" fill="${LIT}"/>` +
      pane(98, 202, 44, 36, seed % 2 === 0),
  );
}

// Neighbours in this list differ in both shape and colour.
const shapes = Object.values(gables);
export const houseSvgs: readonly string[] = Array.from({ length: 18 }, (_, index) => {
  const [wall, door] = paints[index % paints.length] ?? paints[0];
  const gable = shapes[(index + Math.floor(index / 6)) % shapes.length] ?? gables.pointed;
  return house(gable, wall, door, index);
});

/** A plot where a house can still come. */
export const plotSvg = svg(
  '<path d="M12 260V80L85 12l73 68v180z" fill="none" stroke="#17355F" stroke-width="4" stroke-dasharray="12 9"/>' +
    '<path d="M85 130v56M57 158h56" stroke="#17355F" stroke-width="8"/>',
);

/** The same recipient always gets the same house: on the website, in the app and on paper. */
export function houseIndex(recipientId: string): number {
  let sum = 0;
  for (const sign of recipientId) sum = (sum * 31 + sign.charCodeAt(0)) % 1_000_003;
  return sum % houseSvgs.length;
}
