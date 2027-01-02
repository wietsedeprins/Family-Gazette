import { z } from 'zod';

/** The languages in which the product is offered; gazettes get their own list in a later sprint. */
export const localeSchema = z.enum(['nl-BE', 'fr-BE', 'de-BE', 'en-GB']);

export const emailSchema = z.string().trim().max(254).pipe(z.email());
const displayNameSchema = z.string().trim().min(1).max(80);
export const passwordMinLength = 12;
const newPasswordSchema = z.string().min(passwordMinLength).max(128);

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema,
  locale: localeSchema.default('nl-BE'),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Asks for a link by mail. The answer never says whether the address has an account. */
export const passwordResetRequestSchema = z.object({ email: emailSchema });
export type PasswordResetRequest = z.infer<typeof passwordResetRequestSchema>;

const mailedTokenSchema = z.string().min(1).max(128);
export const newPasswordRequestSchema = z.object({
  token: mailedTokenSchema,
  password: newPasswordSchema,
});
export type NewPasswordRequest = z.infer<typeof newPasswordRequestSchema>;

export const confirmEmailRequestSchema = z.object({ token: mailedTokenSchema });
export type ConfirmEmailRequest = z.infer<typeof confirmEmailRequestSchema>;

export const refreshRequestSchema = z.object({ refreshToken: z.string().min(1).max(128) });
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

export const updateProfileRequestSchema = z
  .object({ displayName: displayNameSchema, locale: localeSchema })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'needs at least one field');
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

export const userSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
  /** Whether somebody opened a link that we sent to this address. */
  emailConfirmed: z.boolean(),
  displayName: z.string(),
  locale: z.string(),
});
export type User = z.infer<typeof userSchema>;

export const authResponseSchema = z.strictObject({
  accessToken: z.string(),
  /** Seconds until the access token expires. */
  expiresIn: z.number().int(),
  refreshToken: z.string(),
  user: userSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;
