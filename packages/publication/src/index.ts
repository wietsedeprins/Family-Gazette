import type { PublicationType } from '@fgos/domain';

export interface PrintSpec {
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  safeAreaMm: number;
}

/** Placeholder sizes until a print partner supplies its own specification. */
export const defaultPrintSpecs: Readonly<Record<PublicationType, PrintSpec>> = {
  gazette: { trimWidthMm: 210, trimHeightMm: 297, bleedMm: 3, safeAreaMm: 8 },
  special: { trimWidthMm: 210, trimHeightMm: 297, bleedMm: 3, safeAreaMm: 8 },
  yearbook: { trimWidthMm: 210, trimHeightMm: 210, bleedMm: 3, safeAreaMm: 10 },
};

/** Size of the sheet the renderer must produce: trim plus bleed on every side. */
export function pageSizeWithBleed(spec: PrintSpec): { widthMm: number; heightMm: number } {
  return {
    widthMm: spec.trimWidthMm + 2 * spec.bleedMm,
    heightMm: spec.trimHeightMm + 2 * spec.bleedMm,
  };
}
