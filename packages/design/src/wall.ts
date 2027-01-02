/** The drawings of design "De fotomuur", shared by web, app and print. Flat colours only. */
const NIGHT = '#17355F';
const WHITE = '#FFFFFF';

/** The two stripes of each wallpaper, and the colour of words on it. */
export const wallpapers = {
  green: { light: '#34826A', dark: '#2F7D6B', words: WHITE },
  blue: { light: '#456799', dark: '#3A5C93', words: WHITE },
  apricot: { light: '#F9C09F', dark: '#F7B38D', words: NIGHT },
  sky: { light: '#CBE1ED', dark: '#BFD9E8', words: NIGHT },
} as const;
export type Wallpaper = keyof typeof wallpapers;

export const wallColors = {
  skirting: '#4E2A1C',
  panel: '#FFF4DF',
  edge: WHITE,
  mat: WHITE,
} as const;

/** Of the frames, in turn. */
export const frameColors = [NIGHT, '#C4262A', '#F2B544', '#8A4B2A', WHITE, '#F08FA0'] as const;

/** Upright stripes over the full height. Stretches, so a pair of stripes keeps its own width. */
export function wallpaperSvg(paper: Wallpaper, pairs: number): string {
  const { light, dark } = wallpapers[paper];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pairs * 2} 1" preserveAspectRatio="none">` +
    `<rect width="${pairs * 2}" height="1" fill="${dark}"/>` +
    `<path d="${Array.from({ length: pairs }, (_, at) => `M${at * 2 + 1} 0h1v1h-1z`).join('')}" fill="${light}"/></svg>`
  );
}

/** The string that a frame hangs from, with its nail. It stands on the top edge of the frame. */
export const stringAspectRatio = 52 / 16;
export const stringSvg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 16">` +
  `<path d="M2 16L26 4 50 16" fill="none" stroke="${NIGHT}" stroke-width="2"/>` +
  `<circle cx="26" cy="4" r="3.5" fill="#F2B544"/></svg>`;
