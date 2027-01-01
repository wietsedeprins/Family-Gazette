import {
  type Organization,
  organizationSchema,
  type Resident,
  residentSchema,
  type Site,
  sitePageSchema,
  type StaffMember,
  staffMemberPageSchema,
} from '@fgos/contracts';
import { notFound } from 'next/navigation';
import { load } from './family-api';

const part = encodeURIComponent;

export const loadOrganization = (organizationId: string): Promise<Organization> =>
  load(`/organizations/${part(organizationId)}`, organizationSchema);

export const manages = ({ role }: Organization): boolean => role === 'owner' || role === 'admin';

export async function loadManagedOrganization(organizationId: string): Promise<Organization> {
  const organization = await loadOrganization(organizationId);
  if (!manages(organization)) notFound();
  return organization;
}

/** The sites this person may enter. */
export async function loadSites(
  organizationId: string,
  status: Site['status'] = 'active',
): Promise<Site[]> {
  const path = `/organizations/${part(organizationId)}/sites?limit=100&status=${status}`;
  const { items } = await load(path, sitePageSchema);
  return items.sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}

export async function loadManagedSites(organizationId: string): Promise<Site[]> {
  const sites = await loadSites(organizationId);
  return sites.filter(({ role }) => role === 'site_manager');
}

export async function loadResident(organizationId: string, residentId: string): Promise<Resident> {
  const resident = await load(`/residents/${part(residentId)}`, residentSchema);
  if (resident.organizationId !== organizationId) notFound();
  return resident;
}

export async function loadManagedResident(
  organizationId: string,
  residentId: string,
): Promise<Resident> {
  const resident = await loadResident(organizationId, residentId);
  if (resident.role !== 'site_manager') notFound();
  return resident;
}

export async function loadStaff(organizationId: string): Promise<StaffMember[]> {
  const path = `/organizations/${part(organizationId)}/staff?limit=100`;
  return (await load(path, staffMemberPageSchema)).items;
}
