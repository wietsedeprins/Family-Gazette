import { cropPixels, photoColors, type PhotoEdit, turnedSize } from '@fgos/contracts';
import decodeHeic from 'heic-decode';
import {
  hasUsableDimensions,
  type ImageType,
  maxImagePixels,
  type MediaRejection,
  mediaVariants,
} from '@fgos/domain';
import sharp, { type Sharp } from 'sharp';
import { withoutMetadata } from './jpeg.js';

/** The file itself is the problem, so trying again cannot help. */
export class RejectedImage extends Error {
  constructor(readonly reason: MediaRejection) {
    super(reason);
  }
}

export interface ImageVariants {
  /** Of the largest version, the way up it is meant to be seen. */
  width: number;
  height: number;
  print: Buffer;
  display: Buffer;
  thumbnail: Buffer;
}

function assertDimensions(width: number, height: number): void {
  if (!hasUsableDimensions(width, height)) throw new RejectedImage('bad_dimensions');
}

/** sharp leaves out the HEVC decoder because of its patents; libheif in WebAssembly has one. */
async function openHeic(bytes: Uint8Array): Promise<Sharp> {
  const images = await decodeHeic.all({ buffer: bytes });
  try {
    const [first] = images;
    if (!first) throw new RejectedImage('unreadable');
    assertDimensions(first.width, first.height);
    const { width, height, data } = await first.decode();
    // A view on the same memory: a photo of 12 megapixels already takes 48 MB.
    const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    return sharp(pixels, { raw: { width, height, channels: 4 } });
  } finally {
    images.dispose();
  }
}

async function open(bytes: Uint8Array, type: ImageType): Promise<Sharp> {
  if (type === 'image/heic') return openHeic(bytes);
  const image = sharp(bytes, { limitInputPixels: maxImagePixels, failOn: 'error' });
  const { width, height } = await sharp(bytes, { limitInputPixels: false }).metadata();
  assertDimensions(width, height);
  return image.autoOrient();
}

const fitted = (image: Sharp, side: number) =>
  image.resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true });

async function variantsOf(read: () => Promise<Sharp>): Promise<ImageVariants> {
  try {
    const source = (await read()).flatten({ background: '#ffffff' });
    const { data: print, info } = await fitted(source, mediaVariants.print.maxSide)
      .toColourspace('srgb')
      .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
      .toBuffer({ resolveWithObject: true });
    const [display, thumbnail] = await Promise.all([
      fitted(sharp(print), mediaVariants.display.maxSide).webp({ quality: 80 }).toBuffer(),
      fitted(sharp(print), mediaVariants.thumbnail.maxSide).webp({ quality: 75 }).toBuffer(),
    ]);
    return { width: info.width, height: info.height, print, display, thumbnail };
  } catch (error) {
    if (error instanceof RejectedImage) throw error;
    throw new RejectedImage('unreadable');
  }
}

/** Makes new files from the pixels alone, which leaves the GPS position and other metadata out. */
export const makeVariants = (bytes: Uint8Array, type: ImageType): Promise<ImageVariants> =>
  variantsOf(() => open(bytes, type));

type Colors = ReturnType<typeof photoColors>;

/** In one step and without rounding in between, as a screen does it. */
function recolour(pixels: Buffer, matrix: Colors['matrix'], offset: number): Buffer {
  const [[rr, rg, rb], [gr, gg, gb], [br, bg, bb]] = matrix;
  const add = offset * 255;
  // This array rounds, and stops at 0 and 255.
  const changed = new Uint8ClampedArray(pixels.length);
  for (let at = 0; at < pixels.length; at += 3) {
    const red = pixels[at] ?? 0;
    const green = pixels[at + 1] ?? 0;
    const blue = pixels[at + 2] ?? 0;
    changed[at] = rr * red + rg * green + rb * blue + add;
    changed[at + 1] = gr * red + gg * green + gb * blue + add;
    changed[at + 2] = br * red + bg * green + bb * blue + add;
  }
  return Buffer.from(changed.buffer);
}

/** The same versions of a photo that is here already, after somebody turned, cut or lit it. */
export const editVariants = (original: Uint8Array, edit: PhotoEdit): Promise<ImageVariants> =>
  variantsOf(async () => {
    const upright = sharp(original, { limitInputPixels: maxImagePixels }).autoOrient();
    const { autoOrient: size } = await upright.metadata();
    const turned = upright
      .rotate(edit.turn)
      .extract(cropPixels(edit.crop, turnedSize(size, edit.turn)));
    const cut = await fitted(turned, mediaVariants.print.maxSide)
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { matrix, offset } = photoColors(edit);
    const { width, height } = cut.info;
    return sharp(recolour(cut.data, matrix, offset), { raw: { width, height, channels: 3 } });
  });

/** The photo to keep: every pixel as it was sent, and nothing that says where it was taken. */
export async function makeOriginal(bytes: Uint8Array, type: ImageType): Promise<Uint8Array> {
  try {
    if (type === 'image/jpeg') {
      const { orientation } = await sharp(bytes).metadata();
      const kept = withoutMetadata(bytes, orientation);
      if (kept) return kept;
      // Odd, but readable. Made again at the highest quality there is.
      const again = (await open(bytes, type)).keepIccProfile();
      return await again.jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();
    }
    const image = (await open(bytes, type)).keepIccProfile();
    const { space } = type === 'image/png' ? await sharp(bytes).metadata() : { space: 'srgb' };
    // Without this a PNG of 16 bits per colour would become one of 8.
    return await (space === 'rgb16' ? image.toColourspace('rgb16') : image).png().toBuffer();
  } catch (error) {
    if (error instanceof RejectedImage) throw error;
    throw new RejectedImage('unreadable');
  }
}
