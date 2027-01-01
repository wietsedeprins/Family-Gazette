import { z } from 'zod';
import {
  addressSchema,
  checkedAddressSchema,
  deliveryModeSchema,
  versionSchema,
} from './families.js';
import { emailSchema, localeSchema } from './identity.js';
import { page, pageQuerySchema, tenantRoleSchema } from './tenancy.js';

const hasChange = (body: object) => Object.keys(body).some((key) => key !== 'updatedAt');

const organizationFields = {
  legalName: z.string().trim().min(1).max(120),
  registrationNumber: z.string().trim().max(40).nullable(),
  billingEmail: emailSchema.nullable(),
};

export const createOrganizationRequestSchema = z.object({
  ...organizationFields,
  registrationNumber: organizationFields.registrationNumber.default(null),
  billingEmail: organizationFields.billingEmail.default(null),
  defaultLocale: localeSchema.default('nl-BE'),
});
export type CreateOrganizationRequest = z.infer<typeof createOrganizationRequestSchema>;

export const updateOrganizationRequestSchema = z
  .object({ updatedAt: versionSchema })
  .extend(z.object(organizationFields).partial().shape)
  .refine(hasChange, 'needs at least one change');
export type UpdateOrganizationRequest = z.infer<typeof updateOrganizationRequestSchema>;

export const organizationSchema = z.strictObject({
  id: z.uuid(),
  tenantId: z.uuid(),
  legalName: z.string(),
  /** Only for those who manage the organization; null for everyone else. */
  registrationNumber: z.string().nullable(),
  billingEmail: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  /** The role of the person who asks. */
  role: tenantRoleSchema,
});
export type Organization = z.infer<typeof organizationSchema>;
export const organizationPageSchema = page(organizationSchema);
export type OrganizationPage = z.infer<typeof organizationPageSchema>;

export const siteRoleSchema = z.enum(['site_manager', 'site_staff']);
export type SiteRole = z.infer<typeof siteRoleSchema>;
const siteStatusSchema = z.enum(['active', 'archived']);

const siteNameSchema = z.string().trim().min(1).max(80);

export const createSiteRequestSchema = z.object({
  name: siteNameSchema,
  address: checkedAddressSchema,
});
export type CreateSiteRequest = z.infer<typeof createSiteRequestSchema>;

export const updateSiteRequestSchema = z
  .object({
    updatedAt: versionSchema,
    name: siteNameSchema.optional(),
    address: checkedAddressSchema.optional(),
    status: siteStatusSchema.optional(),
  })
  .refine(hasChange, 'needs at least one change');
export type UpdateSiteRequest = z.infer<typeof updateSiteRequestSchema>;

export const siteQuerySchema = pageQuerySchema.extend({ status: siteStatusSchema.optional() });
export type SiteQuery = z.infer<typeof siteQuerySchema>;

export const siteSchema = z.strictObject({
  id: z.uuid(),
  organizationId: z.uuid(),
  name: z.string(),
  address: addressSchema,
  status: siteStatusSchema,
  /** Residents who are not archived. */
  residentCount: z.number().int(),
  updatedAt: z.iso.datetime(),
  /** What the person who asks may do here. */
  role: siteRoleSchema,
});
export type Site = z.infer<typeof siteSchema>;
export const sitePageSchema = page(siteSchema);
export type SitePage = z.infer<typeof sitePageSchema>;

export const consentGiverSchema = z.enum(['resident', 'representative']);
export type ConsentGiver = z.infer<typeof consentGiverSchema>;

const residentFields = {
  siteId: z.uuid(),
  displayName: z.string().trim().min(1).max(80),
  /** Where the gazette is handed over. */
  room: z.string().trim().max(20).nullable(),
  locale: localeSchema,
  deliveryMode: deliveryModeSchema,
};

/**
 * Strict on purpose: a field that is not in this list, such as a diagnosis, is refused instead of
 * ignored. This product is not a care record.
 */
export const createResidentRequestSchema = z.strictObject({
  ...residentFields,
  room: residentFields.room.default(null),
  locale: localeSchema.default('nl-BE'),
  deliveryMode: deliveryModeSchema.default('print'),
  consentGivenBy: consentGiverSchema,
});
export type CreateResidentRequest = z.infer<typeof createResidentRequestSchema>;

export const updateResidentRequestSchema = z
  .strictObject({
    updatedAt: versionSchema,
    status: z.enum(['active', 'paused']).optional(),
    /** Needed to bring back an archived resident, because archiving ended the earlier consent. */
    consentGivenBy: consentGiverSchema.optional(),
  })
  .extend(z.object(residentFields).partial().shape)
  .refine(hasChange, 'needs at least one change');
export type UpdateResidentRequest = z.infer<typeof updateResidentRequestSchema>;

export const residentQuerySchema = pageQuerySchema.extend({
  siteId: z.uuid().optional(),
  status: z.enum(['active', 'paused', 'archived']).optional(),
});
export type ResidentQuery = z.infer<typeof residentQuerySchema>;

export const residentSchema = z.strictObject({
  id: z.uuid(),
  organizationId: z.uuid(),
  siteId: z.uuid(),
  siteName: z.string(),
  displayName: z.string(),
  room: z.string().nullable(),
  locale: z.string(),
  deliveryMode: deliveryModeSchema,
  status: z.enum(['active', 'paused', 'archived']),
  consent: z.strictObject({
    givenBy: consentGiverSchema,
    recordedAt: z.iso.datetime(),
    recordedByName: z.string(),
  }),
  linkedFamilyCount: z.number().int(),
  openInvitationCount: z.number().int(),
  updatedAt: z.iso.datetime(),
  /** What the person who asks may do at the site of this resident. */
  role: siteRoleSchema,
});
export type Resident = z.infer<typeof residentSchema>;
export const residentPageSchema = page(residentSchema);
export type ResidentPage = z.infer<typeof residentPageSchema>;

export const linkScopeSchema = z.enum(['content', 'content_and_chat']);
export type LinkScope = z.infer<typeof linkScopeSchema>;
const linkStatusSchema = z.enum(['active', 'revoked']);

export const familyLinkQuerySchema = pageQuerySchema.extend({
  status: linkStatusSchema.default('active'),
});
export type FamilyLinkQuery = z.infer<typeof familyLinkQuerySchema>;

/** A linked family as the organization sees it, with the record of who agreed and who ended it. */
export const familyLinkSchema = z.strictObject({
  id: z.uuid(),
  familyName: z.string(),
  relationshipLabel: z.string(),
  accessScope: linkScopeSchema,
  organizationMayPrint: z.boolean(),
  status: linkStatusSchema,
  consentedByName: z.string().nullable(),
  consentedAt: z.iso.datetime().nullable(),
  consentVersion: z.string().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  revokedSide: z.enum(['organization', 'family']).nullable(),
});
export type FamilyLink = z.infer<typeof familyLinkSchema>;
export const familyLinkPageSchema = page(familyLinkSchema);
export type FamilyLinkPage = z.infer<typeof familyLinkPageSchema>;

export const createLinkInvitationRequestSchema = z.object({
  email: emailSchema,
  relationshipLabel: z.string().trim().min(1).max(60),
  accessScope: linkScopeSchema.default('content'),
});
export type CreateLinkInvitationRequest = z.infer<typeof createLinkInvitationRequestSchema>;

/** Has no token: that only travels in the e-mail. */
export const linkInvitationSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
  relationshipLabel: z.string(),
  accessScope: linkScopeSchema,
  status: z.enum(['open', 'declined']),
  expiresAt: z.iso.datetime(),
});
export type LinkInvitation = z.infer<typeof linkInvitationSchema>;
export const linkInvitationPageSchema = page(linkInvitationSchema);
export type LinkInvitationPage = z.infer<typeof linkInvitationPageSchema>;
export const sentLinkInvitationSchema = linkInvitationSchema.extend({ emailSent: z.boolean() });
export type SentLinkInvitation = z.infer<typeof sentLinkInvitationSchema>;

/** What the invited person sees before signing in. */
export const linkInvitationPreviewSchema = z.strictObject({
  organizationName: z.string(),
  siteName: z.string(),
  residentName: z.string(),
  inviterName: z.string(),
  relationshipLabel: z.string(),
  accessScope: linkScopeSchema,
  email: z.string(),
});
export type LinkInvitationPreview = z.infer<typeof linkInvitationPreviewSchema>;

export const acceptLinkInvitationRequestSchema = z.object({
  token: z.string().min(1).max(128),
  familyId: z.uuid(),
  /** No default: whoever answers has to choose. */
  organizationMayPrint: z.boolean(),
});
export type AcceptLinkInvitationRequest = z.infer<typeof acceptLinkInvitationRequestSchema>;

/** A resident as a linked family sees them: no room and no staff names. */
export const linkedResidentSchema = z.strictObject({
  id: z.uuid(),
  displayName: z.string(),
  organizationName: z.string(),
  siteName: z.string(),
  locale: z.string(),
  deliveryMode: deliveryModeSchema,
  relationshipLabel: z.string(),
  accessScope: linkScopeSchema,
  organizationMayPrint: z.boolean(),
  linkedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type LinkedResident = z.infer<typeof linkedResidentSchema>;
export const linkedResidentPageSchema = page(linkedResidentSchema);
export type LinkedResidentPage = z.infer<typeof linkedResidentPageSchema>;

export const updateLinkedResidentRequestSchema = z.object({
  updatedAt: versionSchema,
  organizationMayPrint: z.boolean(),
});
export type UpdateLinkedResidentRequest = z.infer<typeof updateLinkedResidentRequestSchema>;

const siteAccessSchema = z.strictObject({ siteId: z.uuid(), role: siteRoleSchema });
const siteAccessListSchema = z
  .array(siteAccessSchema)
  .max(100)
  .refine((list) => new Set(list.map(({ siteId }) => siteId)).size === list.length, {
    message: 'names a site twice',
  });

export const setStaffSitesRequestSchema = z.object({ sites: siteAccessListSchema });
export type SetStaffSitesRequest = z.infer<typeof setStaffSitesRequestSchema>;

const staffSiteSchema = z.strictObject({
  siteId: z.uuid(),
  siteName: z.string(),
  role: siteRoleSchema,
});

export const staffMemberSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  displayName: z.string(),
  role: tenantRoleSchema,
  /** Empty for owners and admins, who reach every site. */
  sites: z.array(staffSiteSchema),
});
export type StaffMember = z.infer<typeof staffMemberSchema>;
export const staffMemberPageSchema = page(staffMemberSchema);
export type StaffMemberPage = z.infer<typeof staffMemberPageSchema>;

export const createStaffInvitationRequestSchema = z
  .object({
    email: emailSchema,
    role: z.enum(['admin', 'care_staff']),
    sites: siteAccessListSchema.default([]),
  })
  .refine(({ role, sites }) => (role === 'care_staff') === sites.length > 0, {
    path: ['sites'],
    message: 'are needed for care staff, and only for them',
  });
export type CreateStaffInvitationRequest = z.infer<typeof createStaffInvitationRequestSchema>;

export const staffInvitationSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
  role: tenantRoleSchema,
  sites: z.array(staffSiteSchema),
  expiresAt: z.iso.datetime(),
});
export type StaffInvitation = z.infer<typeof staffInvitationSchema>;
export const staffInvitationPageSchema = page(staffInvitationSchema);
export type StaffInvitationPage = z.infer<typeof staffInvitationPageSchema>;
export const sentStaffInvitationSchema = staffInvitationSchema.extend({ emailSent: z.boolean() });
export type SentStaffInvitation = z.infer<typeof sentStaffInvitationSchema>;

export const staffInvitationPreviewSchema = z.strictObject({
  organizationName: z.string(),
  inviterName: z.string(),
  email: z.string(),
  role: tenantRoleSchema,
  siteNames: z.array(z.string()),
});
export type StaffInvitationPreview = z.infer<typeof staffInvitationPreviewSchema>;
