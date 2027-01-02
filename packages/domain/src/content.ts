import type { FamilyRole } from './families.js';

export const messageTypes = ['family_update', 'birthday', 'memory', 'pet'] as const;
export type MessageType = (typeof messageTypes)[number];

/** `scheduled` and `published` also exist in the database, for the publication sprints. */
export const messageStatuses = ['draft', 'submitted', 'archived'] as const;
export type MessageStatus = (typeof messageStatuses)[number];

export const mediaStatuses = ['pending', 'processing', 'ready', 'rejected', 'failed'] as const;
export type MediaStatus = (typeof mediaStatuses)[number];

/** Why a file is refused for good. A `failed` one may be tried again instead. */
export const mediaRejections = [
  'unsupported',
  'size_mismatch',
  'checksum_mismatch',
  'bad_dimensions',
  'unreadable',
] as const;
export type MediaRejection = (typeof mediaRejections)[number];

/** Which file name extensions go with each image type that is accepted. */
export const imageTypes = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/heic': ['heic', 'heif'],
} as const;
export type ImageType = keyof typeof imageTypes;

export const maxUploadBytes = 25 * 1024 * 1024;
/** Below this an image is a speck on paper; above it, decoding takes too much memory. */
export const minImageSide = 200;
export const maxImagePixels = 80_000_000;

export function hasMatchingExtension(filename: string, type: ImageType): boolean {
  const extension = /\.([a-z]+)$/i.exec(filename)?.[1]?.toLowerCase();
  return (imageTypes[type] as readonly string[]).includes(extension ?? '');
}

export function hasUsableDimensions(width: number, height: number): boolean {
  return Math.min(width, height) >= minImageSide && width * height <= maxImagePixels;
}

const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

const heicBrands = new Set(['heic', 'heix', 'heim', 'heis']);

/** Number of leading bytes that `detectImageType` needs. */
export const signatureBytes = 64;

/** Reads the type from the content itself; the name and the declared type prove nothing. */
export function detectImageType(bytes: Uint8Array): ImageType | undefined {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  const text = String.fromCharCode(...bytes.subarray(0, signatureBytes));
  if (text.slice(4, 8) !== 'ftyp') return undefined;
  // The major brand, then the compatible ones: phones also write `mif1` with `heic` behind it.
  const end = Math.min(text.length, new DataView(bytes.buffer, bytes.byteOffset).getUint32(0));
  const brands = [text.slice(8, 12)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(text.slice(at, at + 4));
  return brands.some((brand) => heicBrands.has(brand)) ? 'image/heic' : undefined;
}

/** The sizes that the worker makes. Only these are ever shown or printed; edits start from the original. */
export const mediaVariants = {
  thumbnail: { maxSide: 480, extension: 'webp', contentType: 'image/webp' },
  display: { maxSide: 1_600, extension: 'webp', contentType: 'image/webp' },
  /** 300 dpi on A3. */
  print: { maxSide: 5_000, extension: 'jpg', contentType: 'image/jpeg' },
} as const;
export type MediaVariant = keyof typeof mediaVariants;

export const uploadKey = (mediaId: string) => `uploads/${mediaId}`;
export const variantKey = (mediaId: string, variant: MediaVariant) =>
  `media/${mediaId}/${variant}.${mediaVariants[variant].extension}`;

/**
 * The photo as it was sent, in full size and without loss, but without the place and other hidden
 * details. A JPEG, or a PNG when it was sent as something else. Photos from before 2027-01-05 and
 * edited ones have none.
 */
export const originalKey = (mediaId: string) => `media/${mediaId}/original`;
export const originalType = (sentAs: string) =>
  sentAs === 'image/jpeg' ? 'image/jpeg' : 'image/png';

/** Every file that a photo can have. */
export const mediaKeys = (mediaId: string): string[] => [
  uploadKey(mediaId),
  originalKey(mediaId),
  ...(Object.keys(mediaVariants) as MediaVariant[]).map((variant) => variantKey(mediaId, variant)),
];

export const MEDIA_QUEUE = 'media';
export const PROCESS_MEDIA = 'process';
export interface ProcessMediaJob {
  mediaId: string;
}

interface MessageActor {
  userId: string;
  role: FamilyRole;
}

interface MessageFacts {
  authorId: string;
  /** Part of an edition that was approved or printed. */
  frozen: boolean;
}

/** Only the author changes the words. Whoever composes the gazette may put a message aside. */
export function messageRights(actor: MessageActor, message: MessageFacts) {
  const writes = actor.role !== 'reader';
  const mine = writes && actor.userId === message.authorId;
  return {
    canEdit: mine && !message.frozen,
    canArchive: mine || actor.role === 'family_admin' || actor.role === 'editor',
    /** Asking for a translation and approving it, for the same people who put a message aside. */
    canTranslate: mine || actor.role === 'family_admin' || actor.role === 'editor',
    canDelete: (mine || actor.role === 'family_admin') && !message.frozen,
  };
}
