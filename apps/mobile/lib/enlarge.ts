import { type PhotoCrop, type PhotoEdit, turnedSize, wholePhoto } from '@fgos/contracts';

interface Size {
  width: number;
  height: number;
}

/** The largest size with the same shape that fits. */
export function fitInside({ width, height }: Size, room: Size): Size {
  const scale = Math.min(room.width / width, room.height / height);
  return { width: width * scale, height: height * scale };
}

/**
 * Where to draw the whole photo, before it is turned around its middle, so that `part` of the turned
 * photo fills the paper.
 */
export function enlarge(original: Size, turn: PhotoEdit['turn'], part: PhotoCrop, paper: Size) {
  const turned = turnedSize(original, turn);
  const scale = paper.width / (part.width * turned.width);
  const width = original.width * scale;
  const height = original.height * scale;
  const middle = {
    x: (0.5 - part.x) * turned.width * scale,
    y: (0.5 - part.y) * turned.height * scale,
  };
  return { x: middle.x - width / 2, y: middle.y - height / 2, width, height, middle };
}

/** The part that is shown: all of it while cutting, and only what stays while the light is set. */
export const shownPart = (edit: PhotoEdit, cutting: boolean): PhotoCrop =>
  cutting ? wholePhoto : edit.crop;
