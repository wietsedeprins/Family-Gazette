/**
 * The enamel street signs of design "Het straatnaambord", shared by web, app and print. Yellow is
 * machine work or a proposal and hangs by one screw; blue is approved and screwed on. Flat only.
 */
export const signColors = {
  blue: { plate: '#17355F', ink: '#FFFFFF' },
  yellow: { plate: '#FFD36B', ink: '#17355F' },
  blank: { plate: '#FFF4DF', ink: '#17355F' },
  red: { plate: '#FFF4DF', ink: '#B01F23' },
} as const;
export type SignColor = keyof typeof signColors;

/** The road below the signs. Carries text in `night`. */
export const roadColor = '#C9CED6';

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`;
export const screwSvg = svg(
  '<circle cx="8" cy="8" r="8" fill="#FFFFFF"/><path d="M4 11L12 5" fill="none" stroke="#17355F" stroke-width="2.5"/>',
);
/** Where a screw still has to go. */
export const screwHoleSvg = svg('<circle cx="8" cy="8" r="8" fill="#0F2647"/>');
