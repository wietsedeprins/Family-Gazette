import { describe, expect, it } from 'vitest';
import {
  cropPixels,
  isLargeEnough,
  isUntouched,
  photoColorMatrix,
  photoEditSchema,
  turnedSize,
  untouchedPhoto,
  wholePhoto,
} from './photo-edit.js';

const edit = (change: object) => photoEditSchema.safeParse({ ...untouchedPhoto, ...change });

/** What the matrix makes of one colour, with channels from 0 to 1. */
function shown(change: object, [red, green, blue]: [number, number, number]) {
  const m = photoColorMatrix({ ...untouchedPhoto, ...change });
  return [0, 5, 10].map((at) => {
    const [r = 0, g = 0, b = 0, , add = 0] = m.slice(at, at + 5);
    return Number((r * red + g * green + b * blue + add).toFixed(3));
  });
}

describe('an edit', () => {
  it('stays within the photo and the levels', () => {
    expect(edit({}).success).toBe(true);
    expect(edit({ crop: { x: 0.1, y: 0.2, width: 0.9, height: 0.8 } }).success).toBe(true);
    expect(edit({ crop: { x: 0.2, y: 0, width: 0.9, height: 1 } }).success).toBe(false);
    expect(edit({ crop: { x: 0, y: 0, width: 0, height: 1 } }).success).toBe(false);
    expect(edit({ turn: 45 }).success).toBe(false);
    expect(edit({ brightness: 51 }).success).toBe(false);
    expect(edit({ filter: 'sepia' }).success).toBe(false);
  });

  it('knows when nothing was changed', () => {
    expect(isUntouched(untouchedPhoto)).toBe(true);
    expect(isUntouched({ ...untouchedPhoto, contrast: 1 })).toBe(false);
    expect(isUntouched({ ...untouchedPhoto, turn: 180 })).toBe(false);
    expect(isUntouched({ ...untouchedPhoto, crop: { ...wholePhoto, width: 0.9 } })).toBe(false);
  });
});

describe('a crop', () => {
  it('is measured in the turned photo and never falls outside it', () => {
    const turned = turnedSize({ width: 400, height: 300 }, 90);
    expect(turned).toEqual({ width: 300, height: 400 });
    const half = { x: 0.5, y: 0.5, width: 0.5, height: 0.5 };
    expect(cropPixels(half, turned)).toEqual({ left: 150, top: 200, width: 150, height: 200 });
    const odd = cropPixels({ x: 0.3335, y: 0, width: 0.6666, height: 1 }, { width: 3, height: 3 });
    expect(odd.left + odd.width).toBeLessThanOrEqual(3);
  });

  it('is refused when too little would be left to print', () => {
    const crop = { x: 0, y: 0, width: 0.4, height: 1 };
    expect(isLargeEnough({ ...untouchedPhoto, crop }, { width: 500, height: 400 })).toBe(true);
    expect(isLargeEnough({ ...untouchedPhoto, crop }, { width: 499, height: 400 })).toBe(true);
    expect(isLargeEnough({ ...untouchedPhoto, crop }, { width: 490, height: 400 })).toBe(false);
  });
});

describe('the light', () => {
  const sand: [number, number, number] = [0.8, 0.6, 0.4];

  it('stays as it was without a change', () => {
    expect(shown({}, sand)).toEqual(sand);
  });

  it('gets brighter, harder and greyer', () => {
    expect(shown({ brightness: 50 }, sand)).toEqual([1.2, 0.9, 0.6]);
    // Around the middle, so grey stays grey.
    expect(shown({ contrast: 50 }, [0.5, 0.5, 0.5])).toEqual([0.5, 0.5, 0.5]);
    expect(shown({ contrast: 50 }, sand)).toEqual([0.95, 0.65, 0.35]);
    const [red, green, blue] = shown({ saturation: -50 }, sand);
    expect([green, blue]).toEqual([red, red]);
  });
});
