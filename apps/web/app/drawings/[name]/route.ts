import { airmailSvg, houseSvgs, plotSvg, postmarkSvg, stampSvg } from '@fgos/design';

const drawings: Record<string, string> = {
  'airmail.svg': airmailSvg,
  'postmark.svg': postmarkSvg,
  'stamp.svg': stampSvg,
  'plot.svg': plotSvg,
  ...Object.fromEntries(houseSvgs.map((drawing, index) => [`house-${index}.svg`, drawing])),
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
