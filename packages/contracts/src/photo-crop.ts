import {
  minCropPixels,
  type PhotoCrop,
  type PhotoEdit,
  type PhotoSize,
  type PhotoTurn,
  turnedSize,
  wholePhoto,
} from './photo-edit.js';

/** The shapes a photo can be cut to, and how wide each is for its height. */
export const cropShapes = ['free', 'landscape', 'portrait', 'square'] as const;
export type CropShape = (typeof cropShapes)[number];
const ratios = { landscape: 4 / 3, portrait: 3 / 4, square: 1 } as const;

export const cropCorners = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const;
export type CropCorner = (typeof cropCorners)[number];
const isLeft = (corner: CropCorner) => corner === 'topLeft' || corner === 'bottomLeft';
const isTop = (corner: CropCorner) => corner === 'topLeft' || corner === 'topRight';

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The smallest a crop of this photo may be. A bit more than the limit, because pixels are rounded. */
const smallest = ({ width, height }: PhotoSize) => ({
  width: Math.min(1, (minCropPixels + 1) / width),
  height: Math.min(1, (minCropPixels + 1) / height),
});

/** All of these work on the photo as it is turned, with a crop in parts of it. */
export function moveCrop(crop: PhotoCrop, right: number, down: number): PhotoCrop {
  return {
    ...crop,
    x: clamp(crop.x + right, 0, 1 - crop.width),
    y: clamp(crop.y + down, 0, 1 - crop.height),
  };
}

/** The largest crop of this shape, as close as it can be to where the crop was. */
export function shapeCrop(crop: PhotoCrop, shape: CropShape, size: PhotoSize): PhotoCrop {
  if (shape === 'free') return crop;
  const across = (ratios[shape] * size.height) / size.width;
  const width = Math.min(1, across);
  const height = Math.min(1, 1 / across);
  const middle = { x: crop.x + crop.width / 2, y: crop.y + crop.height / 2 };
  return moveCrop({ x: middle.x - width / 2, y: middle.y - height / 2, width, height }, 0, 0);
}

/** Brings one corner to a point, while the corner across from it stays where it is. */
export function resizeCrop(
  crop: PhotoCrop,
  corner: CropCorner,
  to: { x: number; y: number },
  shape: CropShape,
  size: PhotoSize,
): PhotoCrop {
  const fixed = {
    x: isLeft(corner) ? crop.x + crop.width : crop.x,
    y: isTop(corner) ? crop.y + crop.height : crop.y,
  };
  const least = smallest(size);
  const room = {
    width: isLeft(corner) ? fixed.x : 1 - fixed.x,
    height: isTop(corner) ? fixed.y : 1 - fixed.y,
  };
  let width = clamp(isLeft(corner) ? fixed.x - to.x : to.x - fixed.x, least.width, room.width);
  let height = clamp(isTop(corner) ? fixed.y - to.y : to.y - fixed.y, least.height, room.height);
  if (shape !== 'free') {
    const across = (ratios[shape] * size.height) / size.width;
    // Follows whichever direction was pulled furthest, within the room that both have.
    const pulled = (wanted: number) => Math.abs(wanted - crop.width);
    const byHeight = height * across;
    width = clamp(
      pulled(width) > pulled(byHeight) ? width : byHeight,
      Math.max(least.width, least.height * across),
      Math.min(room.width, room.height * across),
    );
    height = width / across;
  }
  return {
    x: isLeft(corner) ? fixed.x - width : fixed.x,
    y: isTop(corner) ? fixed.y - height : fixed.y,
    width,
    height,
  };
}

export const cornerOf = (crop: PhotoCrop, corner: CropCorner) => ({
  x: isLeft(corner) ? crop.x : crop.x + crop.width,
  y: isTop(corner) ? crop.y : crop.y + crop.height,
});

/** Turns the photo by a quarter, and the crop along with it. */
export function turnEdit(edit: PhotoEdit, to: 'left' | 'right'): PhotoEdit {
  const { x, y, width, height } = edit.crop;
  const quarter = to === 'right' ? 90 : 270;
  const crop =
    to === 'right'
      ? { x: 1 - y - height, y: x, width: height, height: width }
      : { x: y, y: 1 - x - width, width: height, height: width };
  return {
    ...edit,
    turn: ((edit.turn + quarter) % 360) as PhotoTurn,
    crop: moveCrop(crop, 0, 0),
  };
}

export const turnShape = (shape: CropShape): CropShape =>
  shape === 'landscape' ? 'portrait' : shape === 'portrait' ? 'landscape' : shape;

/** The shape that a crop has, to start from when a photo is edited again. */
export function shapeOf({ crop, turn }: PhotoEdit, original: PhotoSize): CropShape {
  if (crop.width === wholePhoto.width && crop.height === wholePhoto.height) return 'free';
  const size = turnedSize(original, turn);
  const ratio = (crop.width * size.width) / (crop.height * size.height);
  const found = (['landscape', 'portrait', 'square'] as const).find(
    (shape) => Math.abs(ratio / ratios[shape] - 1) < 0.005,
  );
  return found ?? 'free';
}
