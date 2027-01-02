import { z } from 'zod';
import { emailSchema, localeSchema } from './identity.js';
import { page, pageQuerySchema } from './tenancy.js';

export const familyRoleSchema = z.enum(['family_admin', 'editor', 'contributor', 'reader']);
export type FamilyRole = z.infer<typeof familyRoleSchema>;

const lifecycleSchema = z.enum(['active', 'paused', 'archived']);

const timezoneSchema = z
  .string()
  .max(64)
  .refine((timeZone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone });
      return true;
    } catch {
      return false;
    }
  }, 'is not a time zone');

/** The version the editor was looking at. A change made since then is never overwritten. */
export const versionSchema = z.iso.datetime();

const hasChange = (body: object) => Object.keys(body).some((key) => key !== 'updatedAt');

/** Archived families and recipients stay out of a list unless asked for by status. */
export const lifecycleQuerySchema = pageQuerySchema.extend({
  status: lifecycleSchema.optional(),
});
export type LifecycleQuery = z.infer<typeof lifecycleQuerySchema>;

const familyNameSchema = z.string().trim().min(1).max(120);

/** The day of the month on which the gazette closes. 31 is the last day, and null is never. */
const closingDaySchema = z.number().int().min(1).max(31).nullable();

export const createFamilyRequestSchema = z.object({
  tenantId: z.uuid(),
  name: familyNameSchema,
  timezone: timezoneSchema.default('Europe/Brussels'),
});
export type CreateFamilyRequest = z.infer<typeof createFamilyRequestSchema>;

export const updateFamilyRequestSchema = z
  .object({
    updatedAt: versionSchema,
    name: familyNameSchema.optional(),
    timezone: timezoneSchema.optional(),
    closingDay: closingDaySchema.optional(),
    status: lifecycleSchema.optional(),
  })
  .refine(hasChange, 'needs at least one change');
export type UpdateFamilyRequest = z.infer<typeof updateFamilyRequestSchema>;

export const familySchema = z.strictObject({
  id: z.uuid(),
  tenantId: z.uuid(),
  name: z.string(),
  timezone: z.string(),
  closingDay: closingDaySchema,
  status: lifecycleSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The role of the person who asks. */
  role: familyRoleSchema,
});
export type Family = z.infer<typeof familySchema>;
export const familyPageSchema = page(familySchema);
export type FamilyPage = z.infer<typeof familyPageSchema>;

export const familyMemberSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  displayName: z.string(),
  role: familyRoleSchema,
});
export type FamilyMember = z.infer<typeof familyMemberSchema>;
export const familyMemberPageSchema = page(familyMemberSchema);
export type FamilyMemberPage = z.infer<typeof familyMemberPageSchema>;

export const changeFamilyRoleRequestSchema = z.object({ role: familyRoleSchema });
export type ChangeFamilyRoleRequest = z.infer<typeof changeFamilyRoleRequestSchema>;

export const createFamilyInvitationRequestSchema = z.object({
  email: emailSchema,
  role: familyRoleSchema,
});
export type CreateFamilyInvitationRequest = z.infer<typeof createFamilyInvitationRequestSchema>;

/** Has no token: that only travels in the e-mail, which is what proves the address. */
export const familyInvitationSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
  role: familyRoleSchema,
  expiresAt: z.iso.datetime(),
});
export type FamilyInvitation = z.infer<typeof familyInvitationSchema>;
export const familyInvitationPageSchema = page(familyInvitationSchema);
export type FamilyInvitationPage = z.infer<typeof familyInvitationPageSchema>;

/** After inviting or sending again. The invitation stands also when the mail server refused. */
export const sentFamilyInvitationSchema = familyInvitationSchema.extend({
  emailSent: z.boolean(),
});
export type SentFamilyInvitation = z.infer<typeof sentFamilyInvitationSchema>;

/** What the invited person sees before signing in. */
export const invitationPreviewSchema = z.strictObject({
  familyName: z.string(),
  inviterName: z.string(),
  email: z.string(),
  role: familyRoleSchema,
});
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;

export const addressSchema = z.strictObject({
  line1: z.string().trim().min(1).max(120),
  line2: z.string().trim().max(120).default(''),
  postalCode: z.string().trim().min(1).max(12),
  city: z.string().trim().min(1).max(80),
  region: z.string().trim().max(80).default(''),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .default('BE'),
});
export type Address = z.infer<typeof addressSchema>;

export const deliveryModeSchema = z.enum(['print', 'digital', 'both']);
export type DeliveryMode = z.infer<typeof deliveryModeSchema>;

const belgianPostalCode = /^[1-9]\d{3}$/;
export const checkedAddressSchema = addressSchema.refine(
  ({ countryCode, postalCode }) => countryCode !== 'BE' || belgianPostalCode.test(postalCode),
  { path: ['postalCode'], message: 'is not a Belgian postal code' },
);

const recipientFields = {
  displayName: z.string().trim().min(1).max(80),
  /** The name on the envelope, when it differs from the name in the gazette. */
  postalName: z.string().trim().max(120).nullable(),
  address: checkedAddressSchema.nullable(),
  email: emailSchema.nullable(),
  locale: localeSchema,
  deliveryMode: deliveryModeSchema,
};

export const createRecipientRequestSchema = z
  .object({
    ...recipientFields,
    postalName: recipientFields.postalName.default(null),
    address: recipientFields.address.default(null),
    email: recipientFields.email.default(null),
    locale: localeSchema.default('nl-BE'),
    deliveryMode: deliveryModeSchema.default('print'),
  })
  .refine(({ deliveryMode, address }) => deliveryMode === 'digital' || address !== null, {
    path: ['address'],
    message: 'is needed for a printed gazette',
  });
export type CreateRecipientRequest = z.infer<typeof createRecipientRequestSchema>;

export const updateRecipientRequestSchema = z
  .object({ updatedAt: versionSchema, status: lifecycleSchema.optional() })
  .extend(z.object(recipientFields).partial().shape)
  .refine(hasChange, 'needs at least one change');
export type UpdateRecipientRequest = z.infer<typeof updateRecipientRequestSchema>;

export const recipientSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid(),
  displayName: z.string(),
  postalName: z.string().nullable(),
  address: addressSchema.nullable(),
  email: z.string().nullable(),
  locale: z.string(),
  deliveryMode: deliveryModeSchema,
  status: lifecycleSchema,
  updatedAt: z.iso.datetime(),
});
export type Recipient = z.infer<typeof recipientSchema>;
export const recipientPageSchema = page(recipientSchema);
export type RecipientPage = z.infer<typeof recipientPageSchema>;
