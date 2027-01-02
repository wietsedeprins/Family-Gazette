import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import {
  type ContentLimits,
  type CreateUploadRequest,
  isLargeEnough,
  isUntouched,
  type Media,
  type PhotoEdit,
  photoEditSchema,
  type PhotoEditState,
  type UploadIntent,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import {
  detectImageType,
  hasMatchingExtension,
  imageTypes,
  type ImageType,
  maxUploadBytes,
  type MediaRejection,
  type MediaStatus,
  signatureBytes,
  uploadKey,
  variantKey,
} from '@fgos/domain';
import type { ObjectStorage } from '@fgos/integrations';
import { EntitlementService } from '../billing/entitlement.service.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { assertOpen, type FamilyAccess } from '../families/family-member.service.js';
import { DATABASE, STORAGE } from '../infrastructure.js';
import { MediaQueue } from './media-queue.js';

const UPLOAD_SECONDS = 15 * 60;
const editLimit = { name: 'photo-edit', max: 300, windowSeconds: 60 * 60 };
const uploadLimit = { name: 'upload', max: 300, windowSeconds: 60 * 60 };

export const mediaFields = {
  id: true,
  processingStatus: true,
  rejectionReason: true,
  width: true,
  height: true,
} as const;

type MediaRow = Prisma.MediaAssetGetPayload<{ select: typeof mediaFields }>;

@Injectable()
export class MediaService {
  constructor(
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
    @Inject(MediaQueue) private readonly queue: MediaQueue,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  async limits({ familyId }: FamilyAccess): Promise<ContentLimits> {
    const { imagesPerMessage } = await this.entitlements.of(this.database, familyId);
    return {
      imagesPerMessage,
      maxUploadBytes,
      mimeTypes: Object.keys(imageTypes) as ImageType[],
    };
  }

  async createUpload(
    actor: FamilyAccess,
    { filename, mimeType, sizeBytes, checksum }: CreateUploadRequest,
    origin: string,
  ): Promise<UploadIntent> {
    assertOpen(actor);
    if (!hasMatchingExtension(filename, mimeType)) {
      throw new BadRequestException('Invalid value for: filename');
    }
    if (sizeBytes > maxUploadBytes) {
      throw new PayloadTooLargeException(
        `A photo can be at most ${maxUploadBytes / 1024 / 1024} MB.`,
      );
    }
    await this.limiter.consume(uploadLimit, actor.userId);

    const { familyId, tenantId, userId } = actor;
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + UPLOAD_SECONDS * 1_000);
    const { url, headers } = await this.storage.signUpload(
      { key: uploadKey(id), contentType: mimeType, sizeBytes, expiresInSeconds: UPLOAD_SECONDS },
      origin,
    );
    await this.database.mediaAsset.create({
      data: {
        id,
        tenantId,
        familyId,
        uploadedBy: userId,
        storageKey: `media/${id}`,
        originalFilename: filename,
        mimeType,
        sizeBytes,
        checksumSha256: checksum ?? null,
      },
    });
    return { mediaId: id, uploadUrl: url, headers, expiresAt: expiresAt.toISOString() };
  }

  /** Can be repeated, for instance when the phone lost the answer. */
  async complete(actor: FamilyAccess, id: string, origin: string): Promise<Media> {
    assertOpen(actor);
    const media = await this.database.mediaAsset.findFirst({
      where: { id, familyId: actor.familyId, uploadedBy: actor.userId },
      select: { ...mediaFields, sizeBytes: true, mimeType: true },
    });
    if (!media) throw new NotFoundException('Not found.');
    const status = media.processingStatus as MediaStatus;
    if (status === 'pending' || status === 'failed') {
      const size = await this.storage.size(uploadKey(id));
      if (size === undefined) throw new ConflictException('The file has not arrived yet.');
      const rejection = await this.inspect(id, size, media);
      await this.database.mediaAsset.updateMany({
        where: { id, processingStatus: status },
        data: rejection
          ? { processingStatus: 'rejected', rejectionReason: rejection }
          : // The worker gives up on work that is older than an hour, counted from here.
            { processingStatus: 'processing', createdAt: new Date() },
      });
      if (rejection) await this.storage.remove([uploadKey(id)]);
      else if (status === 'failed') await this.queue.addAgain(id);
      else await this.queue.add(id);
    } else if (status === 'processing') {
      // The earlier call may have stopped between the database and the queue.
      await this.queue.add(id);
    }
    return this.get(actor, id, origin);
  }

  async get({ familyId, userId }: FamilyAccess, id: string, origin: string): Promise<Media> {
    const row = await this.database.mediaAsset.findFirst({
      where: {
        id,
        familyId,
        OR: [
          // Before it is in a message, and in a draft, a photo belongs to whoever uploaded it.
          { uploadedBy: userId, messageMedia: null, chatMessage: null },
          { chatMessage: { deletedAt: null } },
          {
            messageMedia: {
              messages: {
                status: { not: 'deleted' },
                OR: [{ authorId: userId }, { submittedAt: { not: null } }],
              },
            },
          },
        ],
      },
      select: mediaFields,
    });
    if (!row) throw new NotFoundException('Not found.');
    return this.toMedia(row, origin);
  }

  /** Where editing starts: always from the photo as it was sent, so nothing is lost on the way. */
  async editState(actor: FamilyAccess, id: string, origin: string): Promise<PhotoEditState> {
    const { original, edit } = await this.findOwn(actor, id);
    return { original: await this.toMedia(original, origin), edit };
  }

  /**
   * Makes a photo of its own, and leaves the one in the message and the original as they are. It
   * counts once the author puts it in the message. Without a change the answer is the original.
   */
  async edit(actor: FamilyAccess, id: string, edit: PhotoEdit, origin: string): Promise<Media> {
    assertOpen(actor);
    const { original } = await this.findOwn(actor, id);
    if (isUntouched(edit)) return this.toMedia(original, origin);
    const { width, height } = original;
    if (!width || !height || !isLargeEnough(edit, { width, height })) {
      throw new BadRequestException('Invalid value for: crop');
    }
    await this.limiter.consume(editLimit, actor.userId);
    const { familyId, tenantId, userId } = actor;
    const madeId = crypto.randomUUID();
    const made = await this.database.mediaAsset.create({
      data: {
        id: madeId,
        tenantId,
        familyId,
        uploadedBy: userId,
        storageKey: `media/${madeId}`,
        originalFilename: original.originalFilename,
        mimeType: 'image/jpeg',
        sizeBytes: original.sizeBytes,
        processingStatus: 'processing',
        sourceMediaId: original.id,
        edit,
      },
      select: mediaFields,
    });
    await this.queue.add(made.id);
    return this.toMedia(made, origin);
  }

  /** A photo of this person for a message, with the one it was made from. */
  private async findOwn({ familyId, userId }: FamilyAccess, id: string) {
    const original = { ...mediaFields, originalFilename: true, sizeBytes: true } as const;
    const row = await this.database.mediaAsset.findFirst({
      where: {
        id,
        familyId,
        uploadedBy: userId,
        chatMessage: null,
        OR: [
          { messageMedia: null },
          { messageMedia: { messages: { status: { not: 'deleted' } } } },
        ],
      },
      select: { ...original, edit: true, source: { select: original } },
    });
    if (!row) throw new NotFoundException('Not found.');
    const { edit, source, ...photo } = row;
    const found = source ?? photo;
    if (found.processingStatus !== 'ready') throw new ConflictException('The photo is not ready.');
    return { original: found, edit: edit === null ? null : photoEditSchema.parse(edit) };
  }

  async toMedia(row: MediaRow, origin: string): Promise<Media> {
    const { id, width, height } = row;
    const ready = row.processingStatus === 'ready';
    const [thumbnailUrl, displayUrl] = ready
      ? await Promise.all([
          this.storage.signDownload(variantKey(id, 'thumbnail'), origin),
          this.storage.signDownload(variantKey(id, 'display'), origin),
        ])
      : [null, null];
    return {
      id,
      status: row.processingStatus as MediaStatus,
      rejection: row.rejectionReason as MediaRejection | null,
      width,
      height,
      thumbnailUrl,
      displayUrl,
    };
  }

  /** The cheap checks, so an obviously wrong file gets its answer at once. */
  private async inspect(
    id: string,
    size: number,
    expected: { sizeBytes: bigint; mimeType: string },
  ): Promise<MediaRejection | undefined> {
    if (size !== Number(expected.sizeBytes)) return 'size_mismatch';
    const start = await this.storage.read(uploadKey(id), { bytes: signatureBytes });
    return detectImageType(start) === expected.mimeType ? undefined : 'unsupported';
  }
}
