import { z } from 'zod';
import { type Media, mediaSchema } from './content.js';

/**
 * What can be changed about a photo. First it is turned, then cut, then its light is set. The crop is
 * a part of the turned photo, from 0 to 1, so it means the same for every size of that photo.
 */
const part = z.number().min(0).max(1);
const cropSchema = z
  .strictObject({ x: part, y: part, width: part, height: part })
  // A browser adds fractions with a small error.
  .refine(({ x, width }) => width > 0 && x + width <= 1.0001, 'goes past the photo')
  .refine(({ y, height }) => height > 0 && y + height <= 1.0001, 'goes past the photo');
export type PhotoCrop = z.infer<typeof cropSchema>;

export const photoLevelMax = 50;
const level = z.number().int().min(-photoLevelMax).max(photoLevelMax);

export const photoEditSchema = z.strictObject({
  /** Clockwise, in degrees. */
  turn: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  crop: cropSchema,
  brightness: level,
  contrast: level,
  /** At the lowest level the photo is black and white. */
  saturation: level,
});
export type PhotoEdit = z.infer<typeof photoEditSchema>;
export type PhotoTurn = PhotoEdit['turn'];

export const wholePhoto: PhotoCrop = { x: 0, y: 0, width: 1, height: 1 };
export const untouchedPhoto: PhotoEdit = {
  turn: 0,
  crop: wholePhoto,
  brightness: 0,
  contrast: 0,
  saturation: 0,
};

export function isUntouched({ turn, crop, brightness, contrast, saturation }: PhotoEdit): boolean {
  const whole = crop.width > 0.9999 && crop.height > 0.9999;
  return turn === 0 && whole && brightness === 0 && contrast === 0 && saturation === 0;
}

/** What somebody who edits a photo starts from: the photo as it was sent, and what was changed. */
export const photoEditStateSchema = z.strictObject({
  original: mediaSchema,
  edit: photoEditSchema.nullable(),
});
export interface PhotoEditState {
  original: Media;
  edit: PhotoEdit | null;
}

export interface PhotoSize {
  width: number;
  height: number;
}

/** Smaller than this, a part of a photo is a speck on paper. */
export const minCropPixels = 200;

export const turnedSize = ({ width, height }: PhotoSize, turn: PhotoTurn): PhotoSize =>
  turn % 180 === 0 ? { width, height } : { width: height, height: width };

/** The pixels of a crop, in a photo that was turned already. */
export function cropPixels({ x, y, width, height }: PhotoCrop, size: PhotoSize) {
  const left = Math.min(Math.round(x * size.width), size.width - 1);
  const top = Math.min(Math.round(y * size.height), size.height - 1);
  return {
    left,
    top,
    width: Math.max(1, Math.min(Math.round(width * size.width), size.width - left)),
    height: Math.max(1, Math.min(Math.round(height * size.height), size.height - top)),
  };
}

/** Measured in the size that is printed, as in `width` and `height` of a photo. */
export function isLargeEnough(edit: PhotoEdit, original: PhotoSize): boolean {
  const { width, height } = cropPixels(edit.crop, turnedSize(original, edit.turn));
  return Math.min(width, height) >= minCropPixels;
}

/** How much red, green and blue each weigh in what the eye sees as light. */
const WEIGHTS = [0.2126, 0.7152, 0.0722] as const;

/**
 * The light and colour of an edit as one step: every new channel is a mix of the old ones plus an
 * offset, both for values from 0 to 1. The screens and the printed page use this same step, so what
 * somebody sees while editing is what comes out of the printer.
 */
export function photoColors(edit: Pick<PhotoEdit, 'brightness' | 'contrast' | 'saturation'>) {
  const contrast = 1 + edit.contrast / 100;
  const scale = (1 + edit.brightness / 100) * contrast;
  const colour = 1 + edit.saturation / photoLevelMax;
  const matrix = WEIGHTS.map((_, to) =>
    WEIGHTS.map((weight, from) => scale * (weight * (1 - colour) + (to === from ? colour : 0))),
  ) as [Row, Row, Row];
  return { matrix, offset: 0.5 * (1 - contrast) };
}
type Row = [number, number, number];

/** The same step as the 20 values of an SVG `feColorMatrix` of the type `matrix`. */
export function photoColorMatrix(edit: Parameters<typeof photoColors>[0]): number[] {
  const { matrix, offset } = photoColors(edit);
  return [...matrix.flatMap((row) => [...row, 0, offset]), 0, 0, 0, 1, 0];
}
