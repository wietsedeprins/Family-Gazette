import { expect, it } from 'vitest';
import {
  acceptLinkInvitationRequestSchema,
  createResidentRequestSchema,
  createStaffInvitationRequestSchema,
  residentSchema,
  updateResidentRequestSchema,
} from './index.js';

const siteId = crypto.randomUUID();
const resident = { siteId, displayName: 'Jeanne Peeters', consentGivenBy: 'resident' };

it('wants to know who agreed before a resident is added', () => {
  expect(createResidentRequestSchema.safeParse(resident).success).toBe(true);
  const without = { siteId, displayName: 'Jeanne Peeters' };
  expect(createResidentRequestSchema.safeParse(without).success).toBe(false);
});

it('has no place for medical details', () => {
  const updatedAt = '2027-01-01T10:00:00.000Z';
  for (const field of ['diagnosis', 'medication', 'careLevel', 'notes']) {
    const extra = { [field]: 'iets' };
    expect(createResidentRequestSchema.safeParse({ ...resident, ...extra }).success).toBe(false);
    expect(updateResidentRequestSchema.safeParse({ updatedAt, ...extra }).success).toBe(false);
  }
  // A new field on a resident has to pass this list, and docs/SECURITY.md, first.
  expect(Object.keys(residentSchema.shape).sort()).toEqual([
    'consent',
    'deliveryMode',
    'displayName',
    'id',
    'linkedFamilyCount',
    'locale',
    'openInvitationCount',
    'organizationId',
    'role',
    'room',
    'siteId',
    'siteName',
    'status',
    'updatedAt',
  ]);
});

it('never assumes that the organization may print', () => {
  const answer = { token: 'abc', familyId: crypto.randomUUID() };
  expect(acceptLinkInvitationRequestSchema.safeParse(answer).success).toBe(false);
});

it('gives care staff at least one site, each site once, and admins none', () => {
  const accepts = (role: string, sites: object[]) =>
    createStaffInvitationRequestSchema.safeParse({ email: 'amir@voorbeeld.be', role, sites })
      .success;
  const site = { siteId, role: 'site_staff' };
  expect(accepts('care_staff', [site])).toBe(true);
  expect(accepts('care_staff', [])).toBe(false);
  expect(accepts('care_staff', [site, { siteId, role: 'site_manager' }])).toBe(false);
  expect(accepts('admin', [])).toBe(true);
  expect(accepts('admin', [site])).toBe(false);
});
