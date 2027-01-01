import { describe, expect, it } from 'vitest';
import { canManageRole, hasPermission, isRoleAvailable, tenantRoles } from './index.js';

describe('tenant roles', () => {
  it.each([
    ['owner', true, true, true],
    ['admin', true, true, true],
    ['editor', true, true, false],
    ['member', true, true, false],
    ['viewer', true, false, false],
    ['care_staff', true, false, false],
  ] as const)('%s', (role, read, members, manage) => {
    expect(hasPermission(role, 'tenant:read')).toBe(read);
    expect(hasPermission(role, 'members:read')).toBe(members);
    expect(hasPermission(role, 'members:manage')).toBe(manage);
  });

  it('lets only an owner touch owners and admins', () => {
    const manageable = (actor: (typeof tenantRoles)[number]) =>
      tenantRoles.filter((role) => canManageRole(actor, role));
    expect(manageable('owner')).toEqual(tenantRoles);
    expect(manageable('admin')).toEqual(['editor', 'member', 'viewer', 'care_staff']);
    for (const role of ['editor', 'member', 'viewer', 'care_staff'] as const) {
      expect(manageable(role)).toEqual([]);
    }
  });

  it('keeps care staff out of a family account', () => {
    expect(isRoleAvailable('care_staff', 'consumer')).toBe(false);
    expect(isRoleAvailable('care_staff', 'care_organization')).toBe(true);
  });
});
