import { expect, it } from 'vitest';
import { hasSitePermission, managesOrganization, siteRoles, tenantRoles } from './index.js';

it('lets site staff look and site managers change', () => {
  const may = (permission: 'residents:read' | 'residents:manage') =>
    siteRoles.filter((role) => hasSitePermission(role, permission));
  expect(may('residents:read')).toEqual(['site_manager', 'site_staff']);
  expect(may('residents:manage')).toEqual(['site_manager']);
});

it('opens a whole organization to its owner and admins only', () => {
  expect(tenantRoles.filter(managesOrganization)).toEqual(['owner', 'admin']);
});
