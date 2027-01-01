import { expect, it } from 'vitest';
import {
  checkOrganizationForm,
  checkResidentChangeForm,
  checkResidentForm,
  checkSiteForm,
  checkStaffInvitationForm,
  checkStaffSitesForm,
  describeConsent,
  describeLight,
  describeStaff,
  type Resident,
  siteField,
} from './index.js';

const site = '0b6c1a3e-6f0c-4f0e-8d3a-0f1a2b3c4d5e';
const otherSite = '1c7d2b4f-7a1d-4a1f-9e4b-1a2b3c4d5e6f';
const jeanne: Resident = {
  id: '2d8e3c5a-8b2e-4b2a-8f5c-2b3c4d5e6f7a',
  organizationId: '3e9f4d6b-9c3f-4c3b-9a6d-3c4d5e6f7a8b',
  siteId: site,
  siteName: 'Lindehof',
  displayName: 'Jeanne',
  room: '12',
  locale: 'nl-BE',
  deliveryMode: 'print',
  status: 'active',
  consent: {
    givenBy: 'resident',
    recordedAt: '2027-03-01T23:30:00.000Z',
    recordedByName: 'Sofie',
  },
  linkedFamilyCount: 0,
  openInvitationCount: 0,
  updatedAt: '2027-03-02T09:00:00.000Z',
  role: 'site_manager',
};
const errors = (check: { ok: true } | { ok: false; errors: Record<string, string> }) =>
  check.ok ? [] : Object.keys(check.errors).sort();

it('says what is behind a window', () => {
  const light = (linkedFamilyCount: number, openInvitationCount: number) =>
    describeLight({ linkedFamilyCount, openInvitationCount });
  expect([light(0, 0), light(0, 1), light(1, 1), light(2, 0)]).toEqual([
    'Nog geen familie',
    'Wacht op antwoord',
    '1 familie',
    '2 families',
  ]);
});

it('tells who agreed, on the Belgian date', () => {
  expect(describeConsent(jeanne)).toEqual({
    who: 'Jeanne vroeg dit zelf',
    noted: 'Genoteerd door Sofie op 2 maart 2027',
  });
});

it('needs a name, a site and a recorded consent for a new resident', () => {
  expect(errors(checkResidentForm({ consentGivenBy: '' }))).toEqual([
    'consentGivenBy',
    'displayName',
    'siteId',
  ]);
  const form = { displayName: 'Jeanne', siteId: site, room: ' ', consentGivenBy: 'resident' };
  expect(checkResidentForm(form)).toMatchObject({ ok: true, data: { room: null } });
});

it('never changes the consent along with the details, nor sends unknown fields', () => {
  const form = { displayName: 'Jeanne', siteId: site, consentGivenBy: 'resident', note: 'x' };
  const check = checkResidentChangeForm(form);
  expect(check.ok && Object.keys(check.data).sort()).toEqual([
    'deliveryMode',
    'displayName',
    'locale',
    'room',
    'siteId',
  ]);
});

it('names the address fields of a site that are wrong', () => {
  expect(errors(checkSiteForm({ name: 'Lindehof', postalCode: '90' }))).toEqual([
    'city',
    'line1',
    'postalCode',
  ]);
});

it('collects the sites a colleague may enter', () => {
  const values = { [siteField(site)]: 'site_staff', [siteField(otherSite)]: 'none' };
  const sites = [{ siteId: site, role: 'site_staff' }];
  expect(checkStaffSitesForm(values)).toEqual({ ok: true, data: { sites } });
  const email = 'els@voorbeeld.be';
  expect(checkStaffInvitationForm({ ...values, email, role: 'care_staff' })).toMatchObject({
    ok: true,
    data: { sites },
  });
  // Whoever manages everything needs no list of sites.
  expect(checkStaffInvitationForm({ ...values, email, role: 'admin' })).toMatchObject({
    ok: true,
    data: { sites: [] },
  });
  expect(errors(checkStaffInvitationForm({ email, role: 'care_staff' }))).toEqual(['sites']);
});

it('describes what a colleague may do', () => {
  const base = { id: site, userId: site, displayName: 'Els', sites: [] };
  expect(describeStaff({ ...base, role: 'owner' })).toBe('Beheert alle huizen');
  expect(describeStaff({ ...base, role: 'care_staff' })).toBe('Heeft nog geen huis');
  const sites = [{ siteId: site, siteName: 'Lindehof', role: 'site_staff' as const }];
  expect(describeStaff({ ...base, role: 'care_staff', sites })).toBe('Ziet Lindehof');
});

it('leaves out what an organization does not fill in', () => {
  const form = { legalName: 'Huize Linde', registrationNumber: '', billingEmail: ' ' };
  expect(checkOrganizationForm(form, '2027-03-02T09:00:00.000Z')).toMatchObject({
    ok: true,
    data: { registrationNumber: null, billingEmail: null },
  });
  expect(
    errors(checkOrganizationForm({ ...form, billingEmail: 'x' }, '2027-03-02T09:00:00.000Z')),
  ).toEqual(['billingEmail']);
});
