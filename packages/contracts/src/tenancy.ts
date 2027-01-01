import { z } from 'zod';
import { emailSchema, localeSchema } from './identity.js';

export const tenantRoleSchema = z.enum([
  'owner',
  'admin',
  'editor',
  'member',
  'viewer',
  'care_staff',
]);

export type TenantRole = z.infer<typeof tenantRoleSchema>;

export const pageQuerySchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export const page = <T extends z.ZodType>(item: T) =>
  z.strictObject({ items: z.array(item), nextCursor: z.uuid().nullable() });

/** The `platform` type exists in the database but is never created through the API. */
export const createTenantRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(['consumer', 'care_organization']),
  defaultLocale: localeSchema.default('nl-BE'),
});
export type CreateTenantRequest = z.infer<typeof createTenantRequestSchema>;

export const tenantSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  type: z.enum(['consumer', 'care_organization', 'platform']),
  defaultLocale: z.string(),
  /** Whether content may go to translation or AI software of another company. */
  externalAiEnabled: z.boolean(),
  /** The role of the person who asks. */
  role: tenantRoleSchema,
});
export type Tenant = z.infer<typeof tenantSchema>;

export const updateTenantRequestSchema = z.object({ externalAiEnabled: z.boolean() });
export type UpdateTenantRequest = z.infer<typeof updateTenantRequestSchema>;

export const tenantPageSchema = page(tenantSchema);
export type TenantPage = z.infer<typeof tenantPageSchema>;

export const tenantMemberSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  displayName: z.string(),
  role: tenantRoleSchema,
});
export type TenantMember = z.infer<typeof tenantMemberSchema>;
export const tenantMemberPageSchema = page(tenantMemberSchema);
export type TenantMemberPage = z.infer<typeof tenantMemberPageSchema>;

export const changeRoleRequestSchema = z.object({ role: tenantRoleSchema });
export type ChangeRoleRequest = z.infer<typeof changeRoleRequestSchema>;

export const createInvitationRequestSchema = z.object({
  email: emailSchema,
  role: tenantRoleSchema,
});
export type CreateInvitationRequest = z.infer<typeof createInvitationRequestSchema>;

export const invitationSchema = z.strictObject({
  id: z.uuid(),
  /** Shown once. Only a hash is stored. */
  token: z.string(),
  expiresAt: z.iso.datetime(),
});
export type Invitation = z.infer<typeof invitationSchema>;

export const acceptInvitationRequestSchema = z.object({ token: z.string().min(1).max(128) });
export type AcceptInvitationRequest = z.infer<typeof acceptInvitationRequestSchema>;
