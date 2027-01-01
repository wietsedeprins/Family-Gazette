/**
 * The building of design "Het grote huis", shared by web, app and print. Every resident lives
 * behind a window, and a light is on for each resident someone writes to. Flat colours only.
 */
const FRAME = '#FFF4DF';
const LIT = '#FFD36B';
const WALL = '#A13F32';
/** One colour per family: the same three in every window. */
const PEOPLE = ['#C4262A', '#2F7D6B', '#3A5C93'];

const glass = { dark: '#2A4A7A', waiting: '#F7B38D', one: LIT, two: LIT, three: LIT };
export type WindowState = keyof typeof glass;
export const windowStates = Object.keys(glass) as WindowState[];

export const windowAspectRatio = 180 / 124;

function window(state: WindowState): string {
  const count = ['one', 'two', 'three'].indexOf(state) + 1;
  const people = PEOPLE.slice(0, count).map((colour, index) => {
    const x = 90 + index * 42 - (count - 1) * 21;
    return (
      `<circle cx="${x}" cy="66" r="14" fill="${colour}"/>` +
      `<path d="M${x - 23} 107c0-34 46-34 46 0z" fill="${colour}"/>`
    );
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 124">` +
    `<path d="M6 0h168v114H6zM0 114h180v10H0z" fill="${FRAME}"/>` +
    `<path d="M14 8h152v99H14z" fill="${glass[state]}"/>` +
    `<path d="M90 8v99M14 42h152" stroke="${FRAME}" stroke-width="5"/>${people.join('')}</svg>`
  );
}

export const windowSvgs: Readonly<Record<WindowState, string>> = {
  dark: window('dark'),
  waiting: window('waiting'),
  one: window('one'),
  two: window('two'),
  three: window('three'),
};

/** Who stands behind the window: a figure for each family, up to the three that fit. */
export function windowState(families: number, waiting: boolean): WindowState {
  if (families > 0) return families === 1 ? 'one' : families === 2 ? 'two' : 'three';
  return waiting ? 'waiting' : 'dark';
}

export const roofAspectRatio = 1160 / 130;

/** Stepped gable, clock and chimney. Its walls go on below, in the colour `brick`. */
export const roofSvg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1160 130">` +
  `<path d="M0 130V96h250V64h50V34h50V8h180v26h50v30h50v32h530v34z" fill="${WALL}"/>` +
  `<path d="M800 40h44v60h-44z" fill="${WALL}"/><path d="M794 34h56v12h-56z" fill="${FRAME}"/>` +
  `<circle cx="440" cy="62" r="24" fill="${FRAME}"/><circle cx="440" cy="62" r="18" fill="${LIT}"/>` +
  `<path d="M440 62V50M440 62h10" stroke="#17355F" stroke-width="3"/></svg>`;
