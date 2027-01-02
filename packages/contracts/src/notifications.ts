import { z } from 'zod';

/** What somebody wants to hear about on their phone. */
export const notificationPreferencesSchema = z.strictObject({
  closing: z.boolean(),
  birthdays: z.boolean(),
  messages: z.boolean(),
  /** Says who wrote in the chat, and never what. */
  chat: z.boolean(),
  gazette: z.boolean(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;
export type NotificationKind = keyof NotificationPreferences;

/** The address of a phone at the push service of Expo. */
export const registerPushDeviceRequestSchema = z.strictObject({
  token: z
    .string()
    .max(200)
    .regex(/^Expo(nent)?PushToken\[[\w:-]+\]$/),
});
export type RegisterPushDeviceRequest = z.infer<typeof registerPushDeviceRequestSchema>;

/** What comes along with a notification, so a tap opens the right page. */
export const notificationTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['closing', 'birthdays', 'messages', 'chat']), familyId: z.uuid() }),
  z.object({ kind: z.literal('gazette'), familyId: z.uuid(), editionId: z.uuid() }),
]);
export type NotificationTarget = z.infer<typeof notificationTargetSchema>;
