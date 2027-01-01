import { z } from 'zod';
import { mediaSchema } from './content.js';
import { page, pageQuerySchema } from './tenancy.js';

export const chatBodyMaxLength = 2_000;
export const chatReportNoteMaxLength = 500;
/** Counting stops here; show it as "99+". */
export const maxUnreadCount = 100;

const bodySchema = z.string().trim().max(chatBodyMaxLength);
const counterSchema = z.number().int().min(0).max(2_147_483_647);
const counterQuerySchema = z.coerce.number().pipe(counterSchema);

export const chatRoomSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid(),
  name: z.string(),
  unreadCount: z.number().int().max(maxUnreadCount),
  /** Goes up with every new, changed or deleted message. */
  revision: z.number().int(),
  canWrite: z.boolean(),
  /** An admin of the family stopped this person from writing. */
  blocked: z.boolean(),
});
export type ChatRoom = z.infer<typeof chatRoomSchema>;
export const chatRoomPageSchema = page(chatRoomSchema);
export type ChatRoomPage = z.infer<typeof chatRoomPageSchema>;

export const chatMessageSchema = z.strictObject({
  id: z.uuid(),
  roomId: z.uuid(),
  authorId: z.uuid(),
  authorName: z.string(),
  /** The place in the conversation. Never changes. */
  sequence: z.number().int(),
  /** The last change to this message, in the same numbering as the room. */
  revision: z.number().int(),
  /** Empty once deleted, just like the attachment. */
  body: z.string(),
  attachment: mediaSchema.nullable(),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
  deleted: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
  canReport: z.boolean(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatHistoryQuerySchema = z.object({
  /** The `nextCursor` of the page before: older messages than that one. */
  cursor: counterQuerySchema.optional(),
  limit: pageQuerySchema.shape.limit,
});
export type ChatHistoryQuery = z.infer<typeof chatHistoryQuerySchema>;

export const chatHistorySchema = z.strictObject({
  items: z.array(chatMessageSchema),
  nextCursor: z.string().nullable(),
  /** Ask for the changes after this one. */
  revision: z.number().int(),
});
export type ChatHistory = z.infer<typeof chatHistorySchema>;

export const chatChangesQuerySchema = z.object({
  after: counterQuerySchema,
  limit: pageQuerySchema.shape.limit,
});
export type ChatChangesQuery = z.infer<typeof chatChangesQuerySchema>;

export const chatChangesSchema = z.strictObject({
  /** Every message that is new, changed or deleted, as it is now. Oldest change first. */
  items: z.array(chatMessageSchema),
  revision: z.number().int(),
  hasMore: z.boolean(),
});
export type ChatChanges = z.infer<typeof chatChangesSchema>;

export const sendChatMessageRequestSchema = z
  .object({
    body: bodySchema.default(''),
    attachmentMediaId: z.uuid().optional(),
    /** Made by the client. Sending the same one again gives the first message back. */
    clientMessageId: z.uuid().optional(),
  })
  .refine(({ body, attachmentMediaId }) => body !== '' || attachmentMediaId !== undefined, {
    path: ['body'],
    message: 'is needed when there is no photo',
  });
export type SendChatMessageRequest = z.infer<typeof sendChatMessageRequestSchema>;

export const editChatMessageRequestSchema = z.object({
  /** The revision that was read; 409 when the message changed since. */
  revision: counterSchema,
  body: bodySchema,
});
export type EditChatMessageRequest = z.infer<typeof editChatMessageRequestSchema>;

export const markChatReadRequestSchema = z.object({ sequence: counterSchema });
export type MarkChatReadRequest = z.infer<typeof markChatReadRequestSchema>;

export const chatReportReasonSchema = z.enum(['hurtful', 'too_personal', 'other']);
export type ChatReportReason = z.infer<typeof chatReportReasonSchema>;

export const reportChatMessageRequestSchema = z.object({
  reason: chatReportReasonSchema,
  note: z.string().trim().max(chatReportNoteMaxLength).optional(),
});
export type ReportChatMessageRequest = z.infer<typeof reportChatMessageRequestSchema>;

export const chatReportReceiptSchema = z.strictObject({
  /** False when the only admin of the family wrote the message, so nobody can act on it. */
  reachesAdmin: z.boolean(),
});
export type ChatReportReceipt = z.infer<typeof chatReportReceiptSchema>;

export const chatReportQuerySchema = pageQuerySchema.extend({
  status: z.enum(['open', 'resolved']).default('open'),
});
export type ChatReportQuery = z.infer<typeof chatReportQuerySchema>;

/** Leaves out who reported it. */
export const chatReportSchema = z.strictObject({
  id: z.uuid(),
  messageId: z.uuid(),
  authorId: z.uuid(),
  authorName: z.string(),
  /** What the message said when it was reported. */
  body: z.string(),
  attachment: mediaSchema.nullable(),
  messageDeleted: z.boolean(),
  reason: chatReportReasonSchema,
  note: z.string().nullable(),
  reportedAt: z.iso.datetime(),
  outcome: z.enum(['dismissed', 'handled']).nullable(),
});
export type ChatReport = z.infer<typeof chatReportSchema>;
export const chatReportPageSchema = page(chatReportSchema);
export type ChatReportPage = z.infer<typeof chatReportPageSchema>;

export const resolveChatReportRequestSchema = z.object({
  outcome: z.enum(['dismissed', 'handled']),
});
export type ResolveChatReportRequest = z.infer<typeof resolveChatReportRequestSchema>;

export const blockedChatMemberSchema = z.strictObject({
  memberId: z.uuid(),
  displayName: z.string(),
  blockedAt: z.iso.datetime(),
});
export type BlockedChatMember = z.infer<typeof blockedChatMemberSchema>;
export const blockedChatMemberPageSchema = page(blockedChatMemberSchema);
export type BlockedChatMemberPage = z.infer<typeof blockedChatMemberPageSchema>;
