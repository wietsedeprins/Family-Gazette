import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@fgos/database';
import { photoEditSchema } from '@fgos/contracts';
import {
  detectImageType,
  type ImageType,
  mediaKeys,
  mediaVariants,
  type MediaVariant,
  originalKey,
  originalType,
  uploadKey,
  variantKey,
} from '@fgos/domain';
import type { ObjectStorage } from '@fgos/integrations';
import {
  editVariants,
  type ImageVariants,
  makeOriginal,
  makeVariants,
  RejectedImage,
} from './image.js';

export interface MediaServices {
  database: PrismaClient;
  storage: ObjectStorage;
}

const variants = Object.keys(mediaVariants) as MediaVariant[];

const store = (storage: ObjectStorage, mediaId: string, made: ImageVariants) =>
  Promise.all(
    variants.map((variant) =>
      storage.write(
        variantKey(mediaId, variant),
        made[variant],
        mediaVariants[variant].contentType,
      ),
    ),
  );

/** The best that is kept of a photo. One from before the originals were kept has its print version. */
async function readBest(storage: ObjectStorage, mediaId: string): Promise<Uint8Array> {
  const kept = (await storage.size(originalKey(mediaId))) !== undefined;
  return storage.read(kept ? originalKey(mediaId) : variantKey(mediaId, 'print'));
}

/**
 * Checks an upload and replaces it by the versions that are shown and printed. Safe to repeat: the
 * upload stays until the result is recorded. Throws when another attempt may succeed.
 */
export async function processMedia(
  { database, storage }: MediaServices,
  mediaId: string,
): Promise<void> {
  const media = await database.mediaAsset.findUnique({ where: { id: mediaId } });
  if (media?.processingStatus !== 'processing') return;
  const where = { id: mediaId, processingStatus: 'processing' };
  if (media.sourceMediaId) {
    const edit = photoEditSchema.parse(media.edit);
    const made = await editVariants(await readBest(storage, media.sourceMediaId), edit);
    await store(storage, mediaId, made);
    const { width, height, print } = made;
    const checksumSha256 = createHash('sha256').update(print).digest('hex');
    await database.mediaAsset.updateMany({
      where,
      data: { processingStatus: 'ready', width, height, checksumSha256, sizeBytes: print.length },
    });
    return;
  }
  try {
    // The signed address still worked after the API looked, so everything is checked again here.
    const size = await storage.size(uploadKey(mediaId));
    if (size !== Number(media.sizeBytes)) throw new RejectedImage('size_mismatch');
    const bytes = await storage.read(uploadKey(mediaId));
    const checksumSha256 = createHash('sha256').update(bytes).digest('hex');
    if (media.checksumSha256 && media.checksumSha256 !== checksumSha256) {
      throw new RejectedImage('checksum_mismatch');
    }
    if (detectImageType(bytes) !== media.mimeType) throw new RejectedImage('unsupported');

    const type = media.mimeType as ImageType;
    const made = await makeVariants(bytes, type);
    await store(storage, mediaId, made);
    await storage.write(originalKey(mediaId), await makeOriginal(bytes, type), originalType(type));
    const { width, height } = made;
    await database.mediaAsset.updateMany({
      where,
      data: { processingStatus: 'ready', width, height, checksumSha256 },
    });
  } catch (error) {
    if (!(error instanceof RejectedImage)) throw error;
    await database.mediaAsset.updateMany({
      where,
      data: { processingStatus: 'rejected', rejectionReason: error.reason },
    });
  }
  // What a phone hides in a photo, such as where it was taken, goes with the upload.
  await storage.remove([uploadKey(mediaId)]);
}

/** After the last attempt. The person can ask to try again, so the upload stays. */
export async function markFailed({ database }: MediaServices, mediaId: string): Promise<void> {
  await database.mediaAsset.updateMany({
    where: { id: mediaId, processingStatus: 'processing' },
    data: { processingStatus: 'failed' },
  });
}

const HOUR = 60 * 60 * 1_000;

/** Removes photos that never ended up in a message, and lets go of work that got lost. */
export async function cleanUpMedia(
  { database, storage }: MediaServices,
  now = new Date(),
): Promise<number> {
  await database.mediaAsset.updateMany({
    where: { processingStatus: 'processing', createdAt: { lt: new Date(now.getTime() - HOUR) } },
    data: { processingStatus: 'failed' },
  });
  // A photo that only a gazette still holds is never edited again, so the uncut one can go.
  await database.mediaAsset.updateMany({
    where: {
      sourceMediaId: { not: null },
      processingStatus: 'ready',
      messageMedia: null,
      chatMessage: null,
      editionMedia: { some: {} },
      createdAt: { lt: new Date(now.getTime() - 24 * HOUR) },
    },
    data: { sourceMediaId: null, edit: Prisma.DbNull },
  });
  const unused = {
    messageMedia: null,
    chatMessage: null,
    editionMedia: { none: {} },
    editedPhotos: { none: {} },
    createdAt: { lt: new Date(now.getTime() - 24 * HOUR) },
  };
  const found = await database.mediaAsset.findMany({
    where: unused,
    select: { id: true },
    take: 500,
  });
  for (const { id } of found) {
    await database.$transaction(async (tx) => {
      const { count } = await tx.mediaAsset.deleteMany({ where: { ...unused, id } });
      // Before the commit: when the storage fails, the row stays and the next run tries again.
      if (count) {
        await storage.remove(mediaKeys(id));
      }
    });
  }
  return found.length;
}
