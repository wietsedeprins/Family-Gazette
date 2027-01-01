/**
 * The postcard drawings (design "De briefkaart"), shared by web, app and print. Flat colours only,
 * and no web fonts: the postmark carries text, and an SVG loaded as an image has no access to them.
 */
const svg = (viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;

export const stampAspectRatio = 92 / 108;
export const stampSvg = svg(
  '0 0 92 108',
  '<rect x="1.5" y="1.5" width="89" height="105" fill="#FFF" stroke="#17355F" stroke-width="3" stroke-dasharray="6 4"/>' +
    '<rect x="10" y="10" width="72" height="88" fill="#8FB8A6"/>' +
    '<circle cx="46" cy="25" r="11" fill="#E9E4DC"/><circle cx="46" cy="45" r="26" fill="#E9E4DC"/>' +
    '<path d="M10 98V86c5-11 18-16 36-16s31 5 36 16v12z" fill="#C4262A"/>' +
    '<path d="M37 60h18v16H37z" fill="#F3C9A5"/><circle cx="46" cy="49" r="20" fill="#F3C9A5"/>' +
    '<path d="M26 45c4-14 36-14 40 0-10-5-30-5-40 0z" fill="#E9E4DC"/>' +
    '<g fill="none" stroke="#17355F" stroke-width="2.5"><circle cx="38" cy="50" r="6"/><circle cx="54" cy="50" r="6"/><path d="M44 50h4M39 60q7 6 14 0"/></g>' +
    '<circle cx="38" cy="50" r="2.4" fill="#17355F"/><circle cx="54" cy="50" r="2.4" fill="#17355F"/>',
);

const wave = (y: number) => `M100 ${y}q16-10 32 0t32 0 32 0 32 0`;

export const postmarkAspectRatio = 240 / 100;
export const postmarkSvg = svg(
  '0 0 240 100',
  '<g fill="none" stroke="#C4262A" stroke-width="3"><circle cx="50" cy="50" r="44"/>' +
    `<circle cx="50" cy="50" r="33" stroke-width="1.5"/><path d="${[22, 41, 60, 79].map(wave).join('')}"/></g>` +
    '<g fill="#C4262A" font-family="sans-serif" font-weight="bold" font-size="12" text-anchor="middle">' +
    '<text x="50" y="47">GOED</text><text x="50" y="62">NIEUWS</text></g>',
);

const stripes = Array.from({ length: 27 }, (_, index) => {
  const x = index * 74 - 40;
  return `<path d="M${x + 25} 0h44l-25 54h-44z" fill="${index % 2 ? '#17355F' : '#C4262A'}"/>`;
}).join('');

/** Airmail edging. Wider than any phone; scale by height and let the sides run off. */
export const airmailAspectRatio = 1920 / 54;
export const airmailSvg = svg('0 0 1920 54', `<path d="M0 0h1920v54H0z" fill="#FFF"/>${stripes}`);
