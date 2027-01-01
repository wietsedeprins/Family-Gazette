import decodeHeic from 'heic-decode';
import {
  hasUsableDimensions,
  type ImageType,
  maxImagePixels,
  type MediaRejection,
  mediaVariants,
} from '@fgos/domain';
import sharp, { type Sharp } from 'sharp';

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

/** Makes new files from the pixels alone, which leaves the GPS position and other metadata out. */
export async function makeVariants(bytes: Uint8Array, type: ImageType): Promise<ImageVariants> {
  try {
    const source = (await open(bytes, type)).flatten({ background: '#ffffff' });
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
