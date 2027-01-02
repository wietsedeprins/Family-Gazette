import {
  airmailSvg,
  awningSvg,
  basketSvg,
  closedWindowSvg,
  cobblesSvg,
  gableSvgs,
  goodSvg,
  houseSvgs,
  kioskColors,
  kioskSvg,
  lookSvg,
  neighbourCount,
  neighbourSvg,
  pegSvg,
  plotSvg,
  postmarkSvg,
  roofSvg,
  ropeSvg,
  screwHoleSvg,
  screwSvg,
  stampSvg,
  windowSvgs,
} from '@fgos/design';

const drawings: Record<string, string> = {
  'airmail.svg': airmailSvg,
  'postmark.svg': postmarkSvg,
  'stamp.svg': stampSvg,
  'plot.svg': plotSvg,
  'roof.svg': roofSvg,
  'rope.svg': ropeSvg,
  'peg.svg': pegSvg,
  'basket.svg': basketSvg,
  'screw.svg': screwSvg,
  'screw-hole.svg': screwHoleSvg,
  'awning.svg': awningSvg(2, kioskColors.red),
  'kiosk.svg': kioskSvg(kioskColors.night),
  'good.svg': goodSvg,
  'look.svg': lookSvg,
  'window-closed.svg': closedWindowSvg,
  'cobbles.svg': cobblesSvg,
  'gable-brick.svg': gableSvgs.brick,
  'gable-door.svg': gableSvgs.door,
  ...Object.fromEntries(houseSvgs.map((drawing, index) => [`house-${index}.svg`, drawing])),
  ...Object.fromEntries(
    Array.from({ length: neighbourCount }, (_, index) => [
      [`neighbour-${index}.svg`, neighbourSvg(index, false)],
      [`neighbour-${index}-lit.svg`, neighbourSvg(index, true)],
    ]).flat(),
  ),
  ...Object.fromEntries(
    Object.entries(windowSvgs).map(([state, drawing]) => [`window-${state}.svg`, drawing]),
  ),
};

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(drawings).map((name) => ({ name }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const drawing = drawings[(await params).name];
  if (!drawing) return new Response(null, { status: 404 });
  return new Response(drawing, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
    },
  });
}
