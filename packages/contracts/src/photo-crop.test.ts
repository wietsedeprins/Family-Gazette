import { describe, expect, it } from 'vitest';
import {
  cropCorners,
  cropShapes,
  moveCrop,
  resizeCrop,
  shapeCrop,
  shapeOf,
  turnEdit,
  turnShape,
} from './photo-crop.js';
import {
  cropPixels,
  isLargeEnough,
  photoEditSchema,
  turnedSize,
  untouchedPhoto,
  wholePhoto,
} from './photo-edit.js';

const size = { width: 4_000, height: 3_000 };
const half = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };

describe('a crop', () => {
  it('stays on the photo when it is moved', () => {
    expect(moveCrop(half, 0.1, -0.1)).toEqual({ ...half, x: 0.35, y: 0.15 });
    expect(moveCrop(half, 9, -9)).toEqual({ ...half, x: 0.5, y: 0 });
  });

  it('takes as much of the photo as its shape allows', () => {
    expect(shapeCrop(wholePhoto, 'landscape', size)).toEqual(wholePhoto);
    expect(cropPixels(shapeCrop(half, 'square', size), size)).toEqual({
      left: 500,
      top: 0,
      width: 3_000,
      height: 3_000,
    });
    const right = { x: 0.9, y: 0, width: 0.1, height: 1 };
    expect(cropPixels(shapeCrop(right, 'portrait', size), size)).toMatchObject({
      left: 1_750,
      width: 2_250,
    });
    expect(shapeCrop(half, 'free', size)).toBe(half);
  });

  it('follows a corner, and never gets too small to print or leaves the photo', () => {
    const wide = resizeCrop(half, 'bottomRight', { x: 1, y: 0.5 }, 'free', size);
    expect(wide).toEqual({ x: 0.25, y: 0.25, width: 0.75, height: 0.25 });
    // With a shape, one direction is enough to make it smaller or larger.
    const square = shapeCrop(half, 'square', size);
    for (const x of [0.5, 0.6]) {
      const pulled = resizeCrop(square, 'bottomRight', { x, y: 1 }, 'square', size);
      expect(pulled.width).toBeCloseTo(x - square.x);
      expect(pulled.width * size.width).toBeCloseTo(pulled.height * size.height);
    }
    const points = [-1, 0, 0.3, 0.5, 0.74, 1, 2];
    for (const shape of cropShapes) {
      for (const corner of cropCorners) {
        for (const x of points) {
          for (const y of points) {
            const crop = resizeCrop(half, corner, { x, y }, shape, size);
            const edit = { ...untouchedPhoto, crop };
            expect(photoEditSchema.safeParse(edit).success, JSON.stringify(crop)).toBe(true);
            expect(isLargeEnough(edit, size)).toBe(true);
            if (shape !== 'free') expect(shapeOf(edit, size)).toBe(shape);
          }
        }
      }
    }
  });

  it('turns along with the photo', () => {
    const edit = { ...untouchedPhoto, crop: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 } };
    const right = turnEdit(edit, 'right');
    expect(right.turn).toBe(90);
    expect(right.crop.x).toBeCloseTo(0.4);
    expect(right.crop.y).toBeCloseTo(0.1);
    expect(cropPixels(right.crop, turnedSize(size, 90))).toMatchObject({
      width: 1_200,
      height: 1_200,
    });
    const back = turnEdit(right, 'left');
    expect(back.turn).toBe(0);
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(back.crop[key]).toBeCloseTo(edit.crop[key]);
    }
    expect(turnEdit(edit, 'left').turn).toBe(270);
    expect(['free', 'landscape', 'portrait', 'square'].map((s) => turnShape(s as 'free'))).toEqual([
      'free',
      'portrait',
      'landscape',
      'square',
    ]);
  });
});
