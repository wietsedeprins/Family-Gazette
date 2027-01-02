/** The drawings of design "De donkere kamer", shared by web, app and print. Flat colours only. */
const NIGHT = '#17355F';
const BLUE = '#3A5C93';
const LAMP = '#FFD36B';
const GREY = '#C9CED6';
const WHITE = '#FFFFFF';

export const darkroomColors = {
  wall: '#7C1A22',
  beam: '#A52A2C',
  table: '#4E2A1C',
  edge: '#8A4B2A',
  panel: '#FFF4DF',
  /** What falls outside the crop, over the photo. */
  shade: 'rgba(15, 37, 69, 0.62)',
} as const;

const svg = (viewBox: string, body: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attributes}>${body}</svg>`;
const rect = (x: number, y: number, width: number, height: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;

/** A line to dry photos on. Stretches to any width, as the washing line does. */
export const dryingLineSvg = svg(
  '0 0 1000 40',
  `<path d="M0 2Q500 44 1000 2" fill="none" stroke="${WHITE}" stroke-width="4" vector-effect="non-scaling-stroke"/>`,
  ' preserveAspectRatio="none"',
);

/** The lamp that throws a photo on paper, with its bellows and its pole. */
export const enlargerAspectRatio = 300 / 176;
export const enlargerSvg = svg(
  '0 0 300 176',
  rect(262, 0, 16, 176, '#0F2545') +
    rect(150, 40, 120, 18, '#0F2545') +
    `<path d="M96 0h108l20 70H76z" fill="${NIGHT}"/>` +
    rect(112, 16, 76, 10, LAMP) +
    rect(112, 34, 76, 8, BLUE) +
    [0, 1, 2, 3]
      .map(
        (fold) =>
          `<path d="M${92 + fold * 6} ${74 + fold * 16}h${116 - fold * 12}l-6 14H${98 + fold * 6}z" fill="${fold % 2 ? BLUE : GREY}"/>`,
      )
      .join('') +
    rect(116, 138, 68, 26, NIGHT) +
    rect(126, 164, 48, 12, LAMP),
);

/** A bath in which a photo appears. */
const bath = (left: number, water: string) =>
  `<g transform="translate(${left} 0)"><path d="M0 0h300l-26 70H26z" fill="${WHITE}"/>` +
  `<path d="M22 12h256l-16 46H38z" fill="${water}"/>` +
  `<path d="M60 30q16-10 32 0t32 0 32 0 32 0 32 0" fill="none" stroke="${WHITE}" stroke-width="4"/></g>`;
export const bathsSvg = svg(
  '0 0 1000 70',
  bath(0, '#BFD9E8') + bath(350, '#F7B38D') + bath(700, '#8FB8A6'),
);

/** The corner of a crop, at the top left. Turn it for the others. */
export const cropCornerSvg = svg(
  '0 0 44 44',
  `<path d="M18 42V18H42" fill="none" stroke="${NIGHT}" stroke-width="15"/>` +
    `<path d="M18 40V18H40" fill="none" stroke="${LAMP}" stroke-width="8"/>`,
);

/** For the buttons, in the colour of their words. */
export const turnSvg = (to: 'left' | 'right', color: string) =>
  svg(
    '0 0 32 32',
    `<g${to === 'right' ? ' transform="translate(32 0) scale(-1 1)"' : ''}>` +
      `<path d="M9 13a9 9 0 1 1-1 7" fill="none" stroke="${color}" stroke-width="4"/>` +
      `<path d="M4 4v12h12z" fill="${color}"/></g>`,
  );
const shapes = {
  free: 'M6 5h20v14H6z',
  landscape: 'M4 6h24v13H4z',
  portrait: 'M10 2h12v20H10z',
  square: 'M7 3h18v18H7z',
} as const;
export const cropShapeSvg = (shape: keyof typeof shapes, color: string) =>
  svg(
    '0 0 32 24',
    `<path d="${shapes[shape]}" fill="none" stroke="${color}" stroke-width="3"${shape === 'free' ? ' stroke-dasharray="5 3"' : ''}/>`,
  );
