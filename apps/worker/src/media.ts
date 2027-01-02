import { createHash } from 'node:crypto';
import type { PrismaClient } from '@fgos/database';
import {
  detectImageType,
  type ImageType,
  mediaVariants,
  type MediaVariant,
  uploadKey,
  variantKey,
} from '@fgos/domain';
import type { ObjectStorage } from '@fgos/integrations';
import { makeVariants, RejectedImage } from './image.js';

export interface MediaServices {
  database: PrismaClient;
  storage: ObjectStorage;
}

const variants = Object.keys(mediaVariants) as MediaVariant[];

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

    const made = await makeVariants(bytes, media.mimeType as ImageType);
    await Promise.all(
      variants.map((variant) =>
        storage.write(
          variantKey(mediaId, variant),
          made[variant],
          mediaVariants[variant].contentType,
        ),
      ),
    );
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
  // What a phone hides in a photo, such as where it was taken, goes with the original.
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
  const unused = {
    messageMedia: null,
    chatMessage: null,
    editionMedia: { none: {} },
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
        await storage.remove([
          uploadKey(id),
          ...variants.map((variant) => variantKey(id, variant)),
        ]);
      }
    });
  }
  return found.length;
}
