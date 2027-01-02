import {
  calendarSvg,
  leafSvgs,
  tornEdgeSvg,
  bellSvgs,
  bricksSvg,
  curtainsSvg,
  doorSvg,
  nailSvg,
  airmailSvg,
  awningSvg,
  basketSvg,
  cakeIcings,
  cakeSvg,
  candlesFor,
  cookieTinSvg,
  loafCutSvg,
  bathsSvg,
  closedWindowSvg,
  cobblesSvg,
  cropCornerSvg,
  dryingLineSvg,
  enlargerSvg,
  fenceSvg,
  flowersSvg,
  gableSvgs,
  goodLampSvg,
  goodSvg,
  hillsSvg,
  houseSvgs,
  keyShapes,
  keySvg,
  kioskColors,
  kioskSvg,
  lookSvg,
  neighbourCount,
  neighbourSvg,
  packetSvg,
  pegSvg,
  plantSvgs,
  plotSvg,
  postmarkSvg,
  roofSvg,
  ropeSvg,
  screwHoleSvg,
  screwSvg,
  signDiscSvgs,
  signPoleSvgs,
  stampSvg,
  trackDownSvg,
  trackSvg,
  trainSvg,
  wallpaperSvg,
  windowSvgs,
  wormSvg,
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
  'drying-line.svg': dryingLineSvg,
  'enlarger.svg': enlargerSvg,
  'baths.svg': bathsSvg,
  'crop-corner.svg': cropCornerSvg,
  'screw.svg': screwSvg,
  'screw-hole.svg': screwHoleSvg,
  'awning.svg': awningSvg(2, kioskColors.red),
  'kiosk.svg': kioskSvg(kioskColors.night),
  'good.svg': goodSvg,
  'good-lamp.svg': goodLampSvg,
  'wallpaper.svg': wallpaperSvg('green', 1),
  'look.svg': lookSvg,
  'window-closed.svg': closedWindowSvg,
  'cobbles.svg': cobblesSvg,
  'train.svg': trainSvg(2),
  'train-long.svg': trainSvg(3, 3),
  'track.svg': trackSvg,
  'track-down.svg': trackDownSvg,
  'hills.svg': hillsSvg,
  'packet.svg': packetSvg,
  'cookie-tin.svg': cookieTinSvg,
  'loaf-cut.svg': loafCutSvg,
  ...Object.fromEntries(
    Array.from({ length: candlesFor(99) }, (_, at) => at + 1).flatMap((candles) =>
      cakeIcings.map((icing, at) => [`cake-${candles}-${at}.svg`, cakeSvg(candles, icing)]),
    ),
  ),
  'calendar.svg': calendarSvg,
  'leaf.svg': leafSvgs.whole,
  'leaf-torn.svg': leafSvgs.torn,
  'torn-edge.svg': tornEdgeSvg,
  'door.svg': doorSvg,
  'curtains.svg': curtainsSvg(1_100),
  'bricks.svg': bricksSvg,
  'nail.svg': nailSvg,
  'bell-on.svg': bellSvgs.on,
  'bell-off.svg': bellSvgs.off,
  'fence.svg': fenceSvg,
  'flowers.svg': flowersSvg,
  'worm.svg': wormSvg,
  'gable-brick.svg': gableSvgs.brick,
  'gable-door.svg': gableSvgs.door,
  ...Object.fromEntries(
    keyShapes.flatMap((shape) =>
      (['gold', 'silver'] as const).map((metal) => [
        `key-${shape}-${metal}.svg`,
        keySvg(shape, metal),
      ]),
    ),
  ),
  ...Object.fromEntries(houseSvgs.map((drawing, index) => [`house-${index}.svg`, drawing])),
  ...Object.fromEntries(
    Array.from({ length: neighbourCount }, (_, index) => [
      [`neighbour-${index}.svg`, neighbourSvg(index, false)],
      [`neighbour-${index}-lit.svg`, neighbourSvg(index, true)],
    ]).flat(),
  ),
  ...Object.fromEntries(
    Object.entries(plantSvgs).map(([name, drawing]) => [`plant-${name}.svg`, drawing]),
  ),
  ...Object.fromEntries(
    Object.entries(signPoleSvgs).map(([state, drawing]) => [`pole-${state}.svg`, drawing]),
  ),
  ...Object.fromEntries(
    Object.entries(signDiscSvgs).map(([state, drawing]) => [`sign-${state}.svg`, drawing]),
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
