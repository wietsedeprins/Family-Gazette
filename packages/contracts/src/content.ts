import { z } from 'zod';
import { localeSchema } from './identity.js';
import { versionSchema } from './families.js';
import { page, pageQuerySchema } from './tenancy.js';

export const messageTypeSchema = z.enum(['family_update', 'birthday', 'memory', 'pet']);
export type MessageType = z.infer<typeof messageTypeSchema>;

export const messageStatusSchema = z.enum(['draft', 'submitted', 'archived']);
export type MessageStatus = z.infer<typeof messageStatusSchema>;

export const messageBodyMaxLength = 5_000;

const messageFields = {
  body: z.string().trim().max(messageBodyMaxLength),
  messageType: messageTypeSchema,
  sourceLocale: localeSchema,
  /** In the order in which the photos are shown. */
  mediaIds: z
    .array(z.uuid())
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'names a photo twice'),
};

export const createMessageRequestSchema = z
  .object({
    body: messageFields.body.default(''),
    messageType: messageTypeSchema.default('family_update'),
    sourceLocale: localeSchema.default('nl-BE'),
    mediaIds: messageFields.mediaIds.default([]),
  })
  .refine(({ body, mediaIds }) => body !== '' || mediaIds.length > 0, {
    path: ['body'],
    message: 'is needed when there is no photo',
  });
export type CreateMessageRequest = z.infer<typeof createMessageRequestSchema>;

export const updateMessageRequestSchema = z
  .object({ updatedAt: versionSchema })
  .extend(z.object(messageFields).partial().shape)
  .refine(
    (body) => Object.keys(body).some((key) => key !== 'updatedAt'),
    'needs at least one change',
  );
export type UpdateMessageRequest = z.infer<typeof updateMessageRequestSchema>;

export const messageQuerySchema = pageQuerySchema.extend({
  status: messageStatusSchema.default('submitted'),
});
export type MessageQuery = z.infer<typeof messageQuerySchema>;

const mediaTypeSchema = z.enum(['image/jpeg', 'image/png', 'image/heic']);

export const createUploadRequestSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  mimeType: mediaTypeSchema,
  sizeBytes: z.number().int().min(1),
  /** SHA-256 in hexadecimal. Without it the API still checks the size and the content. */
  checksum: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});
export type CreateUploadRequest = z.infer<typeof createUploadRequestSchema>;

export const uploadIntentSchema = z.strictObject({
  mediaId: z.uuid(),
  /** Takes one PUT of exactly the announced size and type. */
  uploadUrl: z.url(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.iso.datetime(),
});
export type UploadIntent = z.infer<typeof uploadIntentSchema>;

export const mediaSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(['pending', 'processing', 'ready', 'rejected', 'failed']),
  rejection: z
    .enum(['unsupported', 'size_mismatch', 'checksum_mismatch', 'bad_dimensions', 'unreadable'])
    .nullable(),
  /** The next four are null until the photo is ready. The addresses expire. */
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  thumbnailUrl: z.url().nullable(),
  displayUrl: z.url().nullable(),
});
export type Media = z.infer<typeof mediaSchema>;

export const messageSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid(),
  authorName: z.string(),
  messageType: messageTypeSchema,
  body: z.string(),
  sourceLocale: z.string(),
  status: messageStatusSchema,
  submittedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  media: z.array(mediaSchema),
  /** What the person who asks may do with this message. */
  canEdit: z.boolean(),
  canArchive: z.boolean(),
  canTranslate: z.boolean(),
  canDelete: z.boolean(),
});
export type Message = z.infer<typeof messageSchema>;
export const messagePageSchema = page(messageSchema);
export type MessagePage = z.infer<typeof messagePageSchema>;

export const contentLimitsSchema = z.strictObject({
  imagesPerMessage: z.number().int(),
  maxUploadBytes: z.number().int(),
  mimeTypes: z.array(mediaTypeSchema),
});
export type ContentLimits = z.infer<typeof contentLimitsSchema>;
