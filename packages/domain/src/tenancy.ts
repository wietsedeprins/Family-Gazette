export const tenantTypes = ['consumer', 'care_organization', 'platform'] as const;
export type TenantType = (typeof tenantTypes)[number];

export const tenantRoles = ['owner', 'admin', 'editor', 'member', 'viewer', 'care_staff'] as const;
export type TenantRole = (typeof tenantRoles)[number];

export type TenantPermission =
  'tenant:read' | 'members:read' | 'members:manage' | 'settings:manage';

const permissions: Record<TenantRole, ReadonlySet<TenantPermission>> = {
  owner: new Set(['tenant:read', 'members:read', 'members:manage', 'settings:manage']),
  admin: new Set(['tenant:read', 'members:read', 'members:manage', 'settings:manage']),
  editor: new Set(['tenant:read', 'members:read']),
  member: new Set(['tenant:read', 'members:read']),
  viewer: new Set(['tenant:read']),
  // Staff see residents through their assigned sites (Sprint 3), never the whole organization.
  care_staff: new Set(['tenant:read']),
};

export function hasPermission(role: TenantRole, permission: TenantPermission): boolean {
  return permissions[role].has(permission);
}

/** Care staff only exist inside a care organization. */
export function isRoleAvailable(role: TenantRole, tenantType: TenantType): boolean {
  return role !== 'care_staff' || tenantType === 'care_organization';
}

/** Only an owner may appoint, change or invite an owner or admin. */
export function canManageRole(actor: TenantRole, role: TenantRole): boolean {
  if (actor === 'owner') return true;
  return actor === 'admin' && role !== 'owner' && role !== 'admin';
}
