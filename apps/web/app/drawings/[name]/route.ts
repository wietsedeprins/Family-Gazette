import {
  airmailSvg,
  basketSvg,
  houseSvgs,
  pegSvg,
  plotSvg,
  postmarkSvg,
  roofSvg,
  ropeSvg,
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
  ...Object.fromEntries(houseSvgs.map((drawing, index) => [`house-${index}.svg`, drawing])),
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
