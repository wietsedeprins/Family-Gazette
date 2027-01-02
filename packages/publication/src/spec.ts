import type { PublicationType } from '@fgos/domain';

/** What a printer asks of a file, in millimetres of the finished page. */
export interface PrintSpec {
  trimWidthMm: number;
  trimHeightMm: number;
  /** What is printed around the page and cut off again. */
  bleedMm: number;
  /** Nothing that has to be read comes closer to the edge than this. */
  safeAreaMm: number;
  /** Sheets have two sides and booklets four: the number of pages is a multiple of this. */
  pageMultiple: number;
}

export const printProviders = ['mock', 'in_house'] as const;
export type PrintProviderCode = (typeof printProviders)[number];

const a4 = { trimWidthMm: 210, trimHeightMm: 297, bleedMm: 3, safeAreaMm: 8, pageMultiple: 2 };
const square = {
  trimWidthMm: 210,
  trimHeightMm: 210,
  bleedMm: 3,
  safeAreaMm: 10,
  pageMultiple: 4,
};

/** Placeholder sizes until a print partner supplies its own. A new partner is a new entry. */
const specs: Readonly<Record<PrintProviderCode, Readonly<Record<PublicationType, PrintSpec>>>> = {
  mock: { gazette: a4, special: a4, yearbook: square },
  // An office printer, with white around the page to cut off.
  in_house: {
    gazette: { ...a4, safeAreaMm: 10 },
    special: { ...a4, safeAreaMm: 10 },
    yearbook: square,
  },
};

export const printSpecFor = (provider: PrintProviderCode, type: PublicationType): PrintSpec =>
  specs[provider][type];

/** Size of the sheet the renderer must produce: trim plus bleed on every side. */
export function pageSizeWithBleed(spec: PrintSpec): { widthMm: number; heightMm: number } {
  return {
    widthMm: spec.trimWidthMm + 2 * spec.bleedMm,
    heightMm: spec.trimHeightMm + 2 * spec.bleedMm,
  };
}
