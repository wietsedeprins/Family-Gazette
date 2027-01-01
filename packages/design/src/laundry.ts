/** The drawings of design "De waslijn", shared by web, app and print. Flat colours only. */
const svg = (viewBox: string, body: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attributes}>${body}</svg>`;

/** Stretches to any width; the line keeps its thickness where the viewer supports that. */
export const ropeSvg = svg(
  '0 0 1000 40',
  '<path d="M0 2Q500 44 1000 2" fill="none" stroke="#17355F" stroke-width="4" vector-effect="non-scaling-stroke"/>',
  ' preserveAspectRatio="none"',
);

export const pegAspectRatio = 13 / 36;
export const pegSvg = svg(
  '0 0 13 36',
  '<rect width="13" height="36" rx="3" fill="#FFD36B"/><path d="M0 27h13v6a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3z" fill="#B98A1E"/>',
);

/** The laundry basket with what is not on the line yet. */
export const basketAspectRatio = 170 / 120;
export const basketSvg = svg(
  '0 0 170 120',
  '<path d="M24 42c10-26 34-20 42-30 14 8 30-6 42 8 14-4 30 4 38 22z" fill="#FFF"/>' +
    '<path d="M60 42c6-14 20-16 30-26 10 10 30 10 34 26z" fill="#F7B38D"/>' +
    '<path d="M10 40h150l-16 74H26z" fill="#F2B544"/>' +
    '<path d="M16 62h138M21 86h128M48 42l8 72M85 42v72M122 42l-8 72" fill="none" stroke="#8A5A2B" stroke-width="4"/>' +
    '<rect x="4" y="34" width="162" height="13" rx="6" fill="#8A5A2B"/>',
);
