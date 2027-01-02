import type { TenantRole } from './tenancy.js';

export const familyRoles = ['family_admin', 'editor', 'contributor', 'reader'] as const;
export type FamilyRole = (typeof familyRoles)[number];

export const familyStatuses = ['active', 'paused', 'archived'] as const;
export type FamilyStatus = (typeof familyStatuses)[number];

export const deliveryModes = ['print', 'digital', 'both'] as const;
export type DeliveryMode = (typeof deliveryModes)[number];

export const recipientStatuses = ['active', 'paused', 'archived'] as const;
export type RecipientStatus = (typeof recipientStatuses)[number];

export type FamilyPermission =
  | 'family:read'
  | 'family:manage'
  | 'members:read'
  | 'members:manage'
  | 'recipients:read'
  | 'recipients:manage'
  | 'messages:read'
  | 'messages:write'
  | 'birthdays:read'
  | 'birthdays:write'
  | 'layout:manage'
  | 'editions:read'
  | 'editions:manage'
  | 'editions:reopen'
  | 'chat:read'
  | 'chat:write'
  | 'chat:moderate';

const permissions: Record<FamilyRole, ReadonlySet<FamilyPermission>> = {
  family_admin: new Set([
    'family:read',
    'family:manage',
    'members:read',
    'members:manage',
    'recipients:read',
    'recipients:manage',
    'messages:read',
    'messages:write',
    'birthdays:read',
    'birthdays:write',
    'layout:manage',
    'editions:read',
    'editions:manage',
    'editions:reopen',
    'chat:read',
    'chat:write',
    'chat:moderate',
  ]),
  // Composing an edition needs the recipients; postal addresses stay hidden from everyone below.
  editor: new Set([
    'family:read',
    'members:read',
    'recipients:read',
    'messages:read',
    'messages:write',
    'birthdays:read',
    'birthdays:write',
    'layout:manage',
    'editions:read',
    'editions:manage',
    'chat:read',
    'chat:write',
  ]),
  contributor: new Set([
    'family:read',
    'members:read',
    'messages:read',
    'messages:write',
    'birthdays:read',
    'birthdays:write',
    'editions:read',
    'chat:read',
    'chat:write',
  ]),
  reader: new Set([
    'family:read',
    'members:read',
    'messages:read',
    'birthdays:read',
    'editions:read',
    'chat:read',
  ]),
};

export function hasFamilyPermission(role: FamilyRole, permission: FamilyPermission): boolean {
  return permissions[role].has(permission);
}

/** Opening a family touches the billing account, so it is up to whoever manages that account. */
export function canCreateFamily(role: TenantRole): boolean {
  return role === 'owner' || role === 'admin';
}

/** A gazette on paper needs somewhere to go. */
export function needsPostalAddress(mode: DeliveryMode): boolean {
  return mode !== 'digital';
}
