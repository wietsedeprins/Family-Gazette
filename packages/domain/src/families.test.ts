import { expect, it } from 'vitest';
import {
  canCreateFamily,
  type FamilyPermission,
  familyRoles,
  hasFamilyPermission,
  needsPostalAddress,
  tenantRoles,
} from './index.js';

it.each<[FamilyPermission, string[]]>([
  ['family:read', ['family_admin', 'editor', 'contributor', 'reader']],
  ['members:read', ['family_admin', 'editor', 'contributor', 'reader']],
  ['recipients:read', ['family_admin', 'editor']],
  ['family:manage', ['family_admin']],
  ['members:manage', ['family_admin']],
  ['recipients:manage', ['family_admin']],
  ['messages:read', ['family_admin', 'editor', 'contributor', 'reader']],
  ['messages:write', ['family_admin', 'editor', 'contributor']],
  ['birthdays:read', ['family_admin', 'editor', 'contributor', 'reader']],
  ['birthdays:write', ['family_admin', 'editor', 'contributor']],
  ['editions:read', ['family_admin', 'editor', 'contributor', 'reader']],
  ['editions:manage', ['family_admin', 'editor']],
  ['editions:reopen', ['family_admin']],
  ['chat:read', ['family_admin', 'editor', 'contributor', 'reader']],
  ['chat:write', ['family_admin', 'editor', 'contributor']],
  ['chat:moderate', ['family_admin']],
])('%s belongs to %j', (permission, roles) => {
  expect(familyRoles.filter((role) => hasFamilyPermission(role, permission))).toEqual(roles);
});

it('lets only the managers of an account open a family', () => {
  expect(tenantRoles.filter(canCreateFamily)).toEqual(['owner', 'admin']);
});

it('asks for an address when something has to be printed', () => {
  expect(['print', 'digital', 'both'].map((mode) => needsPostalAddress(mode as never))).toEqual([
    true,
    false,
    true,
  ]);
});
