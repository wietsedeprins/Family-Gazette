export {
  bakeryColors,
  cakeAspectRatio,
  cakeIcings,
  cakeSvg,
  candlesFor,
  cookieTinSvg,
  loafCutSvg,
} from './bakery.js';
export {
  belfryAspectRatio,
  belfryColors,
  belfryFloor,
  belfrySceneAspectRatio,
  belfrySceneSvg,
  belfrySvg,
  bellArchAspectRatio,
  bellArchSvgs,
} from './belfry.js';
export {
  roofAspectRatio,
  roofSvg,
  windowAspectRatio,
  type WindowState,
  windowState,
  windowStates,
  windowSvgs,
} from './building.js';
export {
  calendarAspectRatio,
  calendarLines,
  calendarSvg,
  leafAspectRatio,
  leafSvgs,
  tornEdgeSvg,
} from './calendar.js';
export {
  bathsSvg,
  cropCornerSvg,
  cropShapeSvg,
  darkroomColors,
  dryingLineSvg,
  enlargerAspectRatio,
  enlargerSvg,
  turnSvg,
} from './darkroom.js';
export {
  bellSvgs,
  bricksSvg,
  curtainsAspectRatio,
  curtainsSvg,
  doorAspectRatio,
  doorColors,
  doorMatMiddle,
  doorSvg,
  nailSvg,
} from './door.js';
export {
  fenceSvg,
  flowersSvg,
  gardenColors,
  packetAspectRatio,
  packetSvg,
  type Plant,
  plantAboveGround,
  plantAspectRatio,
  plantOf,
  plants,
  plantSvgs,
  wormSvg,
} from './garden.js';
export { houseAspectRatio, houseIndex, houseSvgs, plotSvg } from './houses.js';
export {
  keyAspectRatio,
  keyColors,
  type KeyMetal,
  type KeyShape,
  keyShapes,
  keySvg,
} from './keys.js';
export {
  awningHeight,
  awningSvg,
  goodLampSvg,
  goodSvg,
  kioskAspectRatio,
  kioskColors,
  kioskPapers,
  kioskSvg,
  lookSvg,
} from './kiosk.js';
export { basketAspectRatio, basketSvg, pegAspectRatio, pegSvg, ropeSvg } from './laundry.js';
export {
  closedWindowSvg,
  cobblesSvg,
  gableSvgs,
  neighbourAspectRatio,
  neighbourCount,
  neighbourIndex,
  neighbourSvg,
  pavedSvg,
} from './neighbours.js';
export {
  departureSvg,
  hillsSvg,
  platformColors,
  poleAspectRatio,
  signDiscSvgs,
  signPoleSvgs,
  type SignState,
  signStates,
  trackDownSvg,
  trackSvg,
  trainAspectRatio,
  trainSvg,
} from './platform.js';
export {
  airmailAspectRatio,
  airmailSvg,
  postmarkAspectRatio,
  postmarkSvg,
  stampAspectRatio,
  stampSvg,
} from './post.js';
export { roadColor, screwHoleSvg, screwSvg, type SignColor, signColors } from './signs.js';
export { streetAspectRatio, streetSvg } from './street.js';
export {
  frameColors,
  stringAspectRatio,
  stringSvg,
  wallColors,
  type Wallpaper,
  wallpapers,
  wallpaperSvg,
} from './wall.js';

/** The Ochtendronde palette. Text pairs are checked against WCAG AA in the tests. */
export const colors = {
  night: '#17355F',
  dusk: '#3A5C93',
  cobble: '#2B3B6C',
  apricot: '#F7B38D',
  dawn: '#FBD08F',
  lamp: '#FFD36B',
  mailbox: '#C4262A',
  door: '#2F7D6B',
  paper: '#FFFFFF',
  brick: '#A13F32',
  noon: '#BFD9E8',
} as const;

export type ColorName = keyof typeof colors;

/** Foreground and background combinations that may carry text. */
export const textPairs: ReadonlyArray<readonly [ColorName, ColorName]> = [
  ['paper', 'night'],
  ['paper', 'dusk'],
  ['paper', 'cobble'],
  ['paper', 'mailbox'],
  ['paper', 'door'],
  ['night', 'paper'],
  ['night', 'dawn'],
  ['night', 'apricot'],
  ['mailbox', 'paper'],
  ['lamp', 'night'],
  ['paper', 'brick'],
  ['night', 'noon'],
  ['night', 'lamp'],
];
