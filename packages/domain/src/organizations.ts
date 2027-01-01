import type { TenantRole } from './tenancy.js';

export const siteRoles = ['site_manager', 'site_staff'] as const;
export type SiteRole = (typeof siteRoles)[number];

export const siteStatuses = ['active', 'archived'] as const;
export type SiteStatus = (typeof siteStatuses)[number];

/** Who said that this person wants a gazette: the residents themselves, or who speaks for them. */
export const consentGivers = ['resident', 'representative'] as const;
export type ConsentGiver = (typeof consentGivers)[number];

/**
 * What a family may do for a resident. The database also knows `admin`, but nobody can hand it out:
 * the details of a resident stay with the organization.
 */
export const linkScopes = ['content', 'content_and_chat'] as const;
export type LinkScope = (typeof linkScopes)[number];

export const linkStatuses = ['active', 'revoked'] as const;
export type LinkStatus = (typeof linkStatuses)[number];

/** The wording a family agrees to. A new wording gets a new version; earlier consents keep theirs. */
export const linkConsentVersion = '2027-01';

export type SitePermission = 'residents:read' | 'residents:manage';

const permissions: Record<SiteRole, ReadonlySet<SitePermission>> = {
  site_manager: new Set(['residents:read', 'residents:manage']),
  site_staff: new Set(['residents:read']),
};

export function hasSitePermission(role: SiteRole, permission: SitePermission): boolean {
  return permissions[role].has(permission);
}

/** Everyone else in a care organization only sees the sites they are assigned to. */
export function managesOrganization(role: TenantRole): boolean {
  return role === 'owner' || role === 'admin';
}
