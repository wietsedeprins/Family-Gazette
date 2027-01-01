import { randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  CreateResidentRequest,
  FamilyLinkPage,
  LinkedResident,
  LinkedResidentPage,
  LinkInvitationPage,
  Organization,
  OrganizationPage,
  Resident,
  ResidentPage,
  SentLinkInvitation,
  SentStaffInvitation,
  Site,
  SitePage,
  StaffInvitationPage,
  StaffMember,
  StaffMemberPage,
} from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const address = { line1: 'Lindestraat 40', postalCode: '9000', city: 'Gent' };

const as = (user: AuthResponse) => {
  const token = user.accessToken;
  return {
    get: (path: string) => api.call('GET', path, { token }),
    post: (path: string, body?: unknown) => api.call('POST', path, { token, body }),
    put: (path: string, body: unknown) => api.call('PUT', path, { token, body }),
    patch: (path: string, body: unknown) => api.call('PATCH', path, { token, body }),
    delete: (path: string) => api.call('DELETE', path, { token }),
  };
};

async function addSite(owner: AuthResponse, organizationId: string, name: string) {
  const path = `/organizations/${organizationId}/sites`;
  const response = await as(owner).post(path, { name, address });
  expect(response.status).toBe(201);
  return response.json<Site>();
}

async function addResident(
  by: AuthResponse,
  organizationId: string,
  siteId: string,
  extra: Partial<CreateResidentRequest> = {},
) {
  const body = { siteId, displayName: 'Jeanne Peeters', consentGivenBy: 'resident', ...extra };
  const response = await as(by).post(`/organizations/${organizationId}/residents`, body);
  expect(response.status).toBe(201);
  return response.json<Resident>();
}

/** Staff are added directly; the tests about invitations go through the e-mail. */
async function addStaff(
  organization: Organization,
  siteId: string,
  role: 'site_manager' | 'site_staff',
) {
  const user = await api.register('Amir');
  const membershipId = await api.addMember(organization.tenantId, user.user.id, 'care_staff');
  await api.database.siteStaff.create({ data: { siteId, membershipId, role } });
  return { ...user, membershipId };
}

/** Two sites with one resident each, a manager of site A and someone who may only look there. */
async function organizationWithSites() {
  const owner = await api.register('Sofie');
  const created = await as(owner).post('/organizations', { legalName: 'Huize Linde' });
  expect(created.status).toBe(201);
  const organization = created.json<Organization>();
  const { id } = organization;
  const siteA = await addSite(owner, id, 'Lindehof');
  const siteB = await addSite(owner, id, 'Ter Beke');
  const [jeanne, simone, manager, viewer] = await Promise.all([
    addResident(owner, id, siteA.id, { room: '12' }),
    addResident(owner, id, siteB.id, { displayName: 'Simone Maes' }),
    addStaff(organization, siteA.id, 'site_manager'),
    addStaff(organization, siteA.id, 'site_staff'),
  ]);
  return { owner, organization, siteA, siteB, jeanne, simone, manager, viewer };
}

async function familyWithAdmin() {
  const admin = await api.register('Lotte');
  return { admin, ...(await api.createFamily(admin.accessToken)) };
}

async function inviteFamily(by: AuthResponse, residentId: string, email: string) {
  const response = await as(by).post(`/residents/${residentId}/link-invitations`, {
    email,
    relationshipLabel: 'Haar kinderen',
  });
  expect(response.status).toBe(201);
  return response.json<SentLinkInvitation>();
}

async function link(by: AuthResponse, residentId: string, organizationMayPrint = false) {
  const family = await familyWithAdmin();
  await inviteFamily(by, residentId, family.admin.user.email);
  const token = api.lastInvitationToken(family.admin.user.email);
  const body = { token, familyId: family.id, organizationMayPrint };
  const response = await as(family.admin).post('/link-invitations/accept', body);
  expect(response.status).toBe(200);
  return { ...family, linked: response.json<LinkedResident>() };
}

const actions = async (tenantId: string, prefix: string) =>
  (await api.database.auditLog.findMany({ where: { tenantId }, orderBy: { id: 'asc' } }))
    .filter(({ action }) => action.startsWith(prefix))
    .map(({ action }) => action);

describe('organizations', () => {
  it('have a profile of which the details stay with its managers', async () => {
    const { owner, organization, viewer } = await organizationWithSites();
    const path = `/organizations/${organization.id}`;
    const change = {
      updatedAt: organization.updatedAt,
      legalName: 'Huize Linde vzw',
      billingEmail: 'facturen@voorbeeld.be',
    };
    expect((await as(owner).patch(path, change)).json()).toMatchObject({
      legalName: 'Huize Linde vzw',
      billingEmail: 'facturen@voorbeeld.be',
    });
    expect((await as(owner).patch(path, change)).status).toBe(409);
    expect((await as(viewer).get(path)).json()).toMatchObject({
      legalName: 'Huize Linde vzw',
      billingEmail: null,
      role: 'care_staff',
    });
    expect((await as(viewer).patch(path, change)).status).toBe(403);
    const mine = (await as(viewer).get('/organizations')).json<OrganizationPage>();
    expect(mine.items.map(({ id }) => id)).toEqual([organization.id]);
    expect(await actions(organization.tenantId, 'organization.')).toEqual([
      'organization.created',
      'organization.updated',
    ]);
  });

  it('also come with a care account that was made as a tenant', async () => {
    const owner = await api.register();
    const tenantId = await api.createTenant(owner.accessToken, 'care_organization');
    const { items } = (await as(owner).get('/organizations')).json<OrganizationPage>();
    expect(items).toMatchObject([{ tenantId, role: 'owner' }]);
  });

  it('do not exist for outsiders', async () => {
    const [{ organization, siteA, jeanne }, outsider] = await Promise.all([
      organizationWithSites(),
      organizationWithSites(),
    ]);
    const stranger = as(outsider.owner);
    const base = `/organizations/${organization.id}`;
    const resident = `/residents/${jeanne.id}`;
    const statuses = await Promise.all([
      stranger.get(base),
      stranger.get(`${base}/sites`),
      stranger.get(`${base}/residents`),
      stranger.get(`${base}/staff`),
      stranger.post(`${base}/residents`, {
        siteId: siteA.id,
        displayName: 'X',
        consentGivenBy: 'resident',
      }),
      stranger.get(resident),
      stranger.delete(resident),
      stranger.get(`${resident}/family-links`),
      stranger.get(`${resident}/link-invitations`),
      // Another organization's site inside their own organization.
      stranger.patch(`/organizations/${outsider.organization.id}/sites/${siteA.id}`, {
        updatedAt: siteA.updatedAt,
        name: 'Gekaapt',
      }),
      stranger.post(`/organizations/${outsider.organization.id}/residents`, {
        siteId: siteA.id,
        displayName: 'X',
        consentGivenBy: 'resident',
      }),
      stranger.patch(`/residents/${outsider.jeanne.id}`, {
        updatedAt: outsider.jeanne.updatedAt,
        siteId: siteA.id,
      }),
      stranger.get('/organizations/geen-uuid'),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual(statuses.map(() => 404));
    const list = await stranger.get(
      `/organizations/${outsider.organization.id}/residents?siteId=${siteA.id}`,
    );
    expect(list.json<ResidentPage>().items).toEqual([]);
  });

  it('keep a site open as long as someone lives there', async () => {
    const { owner, organization, siteA, siteB, simone } = await organizationWithSites();
    const path = `/organizations/${organization.id}/sites/${siteB.id}`;
    const archive = { updatedAt: siteB.updatedAt, status: 'archived' };
    expect((await as(owner).patch(path, archive)).status).toBe(409);
    await as(owner).patch(`/residents/${simone.id}`, {
      updatedAt: simone.updatedAt,
      siteId: siteA.id,
    });
    expect((await as(owner).patch(path, archive)).status).toBe(200);
    const sites = (await as(owner).get(`/organizations/${organization.id}/sites`)).json<SitePage>();
    expect(sites.items).toMatchObject([{ name: 'Lindehof', residentCount: 2 }]);
    const body = { siteId: siteB.id, displayName: 'Roger', consentGivenBy: 'resident' };
    const add = await as(owner).post(`/organizations/${organization.id}/residents`, body);
    expect(add.status).toBe(409);
  });
});

describe('staff', () => {
  it('of site A cannot reach residents in site B', async () => {
    const { organization, siteA, siteB, jeanne, simone, manager } = await organizationWithSites();
    const staff = as(manager);
    const base = `/organizations/${organization.id}`;

    const sites = (await staff.get(`${base}/sites`)).json<SitePage>();
    expect(sites.items.map(({ id, role }) => [id, role])).toEqual([[siteA.id, 'site_manager']]);
    const residents = (await staff.get(`${base}/residents`)).json<ResidentPage>();
    expect(residents.items.map(({ id }) => id)).toEqual([jeanne.id]);
    const other = await staff.get(`${base}/residents?siteId=${siteB.id}`);
    expect(other.json<ResidentPage>().items).toEqual([]);

    const path = `/residents/${simone.id}`;
    const { updatedAt } = simone;
    const statuses = await Promise.all([
      staff.get(path),
      staff.patch(path, { updatedAt, displayName: 'X' }),
      staff.delete(path),
      staff.get(`${path}/family-links`),
      staff.post(`${path}/link-invitations`, {
        email: 'iemand@voorbeeld.be',
        relationshipLabel: 'Kind',
      }),
      staff.post(`${base}/residents`, {
        siteId: siteB.id,
        displayName: 'X',
        consentGivenBy: 'resident',
      }),
      staff.patch(`/residents/${jeanne.id}`, { updatedAt: jeanne.updatedAt, siteId: siteB.id }),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual(statuses.map(() => 404));
  });

  it('may look or change, depending on the role at the site', async () => {
    const { organization, siteA, jeanne, manager, viewer } = await organizationWithSites();
    const path = `/residents/${jeanne.id}`;
    const change = { updatedAt: jeanne.updatedAt, room: '14' };
    const add = { siteId: siteA.id, displayName: 'Maria Claes', consentGivenBy: 'representative' };
    const residents = `/organizations/${organization.id}/residents`;

    expect((await as(viewer).get(path)).json()).toMatchObject({ role: 'site_staff', room: '12' });
    const refused = await Promise.all([
      as(viewer).patch(path, change),
      as(viewer).delete(path),
      as(viewer).post(residents, add),
      as(viewer).post(`${path}/link-invitations`, {
        email: 'iemand@voorbeeld.be',
        relationshipLabel: 'Kind',
      }),
      as(viewer).get(`/organizations/${organization.id}/staff`),
      as(manager).get(`/organizations/${organization.id}/staff`),
      as(manager).post(`/organizations/${organization.id}/sites`, { name: 'X', address }),
    ]);
    expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 403));
    expect((await as(manager).patch(path, change)).json()).toMatchObject({ room: '14' });
    expect((await as(manager).post(residents, add)).status).toBe(201);
  });

  it('loses a site, or everything, at once', async () => {
    const { owner, organization, siteA, siteB, jeanne, simone, manager } =
      await organizationWithSites();
    const path = `/organizations/${organization.id}/staff/${manager.membershipId}`;
    const sites = [{ siteId: siteB.id, role: 'site_staff' }];
    const changed = await as(owner).put(`${path}/sites`, { sites });
    expect(changed.json<StaffMember>().sites).toEqual([
      { siteId: siteB.id, siteName: 'Ter Beke', role: 'site_staff' },
    ]);
    const see = async (id: string) => (await as(manager).get(`/residents/${id}`)).status;
    expect([await see(jeanne.id), await see(simone.id)]).toEqual([404, 200]);

    expect((await as(owner).delete(path)).status).toBe(204);
    expect(await see(simone.id)).toBe(404);
    expect((await as(manager).get(`/organizations/${organization.id}`)).status).toBe(404);
    const staff = (
      await as(owner).get(`/organizations/${organization.id}/staff`)
    ).json<StaffMemberPage>();
    expect(staff.items.map(({ id }) => id)).not.toContain(manager.membershipId);
    expect(await actions(organization.tenantId, 'staff.')).toEqual([
      'staff.sites_changed',
      'staff.removed',
    ]);

    const foreign = await organizationWithSites();
    const wrong = [{ siteId: foreign.siteA.id, role: 'site_staff' }];
    const other = `/organizations/${organization.id}/staff`;
    const ownerRow = staff.items.find(({ role }) => role === 'owner')?.id ?? '';
    expect((await as(owner).put(`${other}/${ownerRow}/sites`, { sites })).status).toBe(409);
    expect((await as(owner).delete(`${other}/${ownerRow}`)).status).toBe(409);
    const colleague = await addStaff(organization, siteA.id, 'site_staff');
    const give = (body: unknown) => as(owner).put(`${other}/${colleague.membershipId}/sites`, body);
    expect((await give({ sites: wrong })).status).toBe(400);
  });

  it('joins through an e-mail that carries the sites', async () => {
    const { owner, organization, siteA, siteB, jeanne, simone, manager } =
      await organizationWithSites();
    const els = await api.register('Els');
    const path = `/organizations/${organization.id}/staff-invitations`;
    const body = {
      email: els.user.email,
      role: 'care_staff',
      sites: [{ siteId: siteA.id, role: 'site_staff' }],
    };
    expect((await as(manager).post(path, body)).status).toBe(403);
    const sent = await as(owner).post(path, body);
    expect(sent.status).toBe(201);
    expect(sent.json<SentStaffInvitation>()).toMatchObject({ emailSent: true });
    expect(sent.text).not.toContain('token');
    expect((await as(owner).post(path, body)).status).toBe(409);
    const first = api.lastInvitationToken(els.user.email);

    const { id } = sent.json<SentStaffInvitation>();
    expect((await as(owner).post(`${path}/${id}/resend`)).status).toBe(200);
    const token = api.lastInvitationToken(els.user.email);
    const preview = (value: string) =>
      api.call('POST', '/invitations/preview', { body: { token: value } });
    expect((await preview(first)).status).toBe(404);
    expect((await preview(token)).json()).toEqual({
      organizationName: 'Huize Linde',
      inviterName: 'Sofie',
      email: els.user.email,
      role: 'care_staff',
      siteNames: ['Lindehof'],
    });

    expect((await as(manager).post('/invitations/accept', { token })).status).toBe(404);
    expect((await as(els).post('/invitations/accept', { token })).status).toBe(200);
    expect((await as(els).get(`/residents/${jeanne.id}`)).status).toBe(200);
    expect((await as(els).get(`/residents/${simone.id}`)).status).toBe(404);
    expect((await as(owner).post(path, body)).status).toBe(409);

    // An invitation that is withdrawn stops working.
    const roger = await api.register('Roger');
    const other = {
      ...body,
      email: roger.user.email,
      sites: [{ siteId: siteB.id, role: 'site_manager' }],
    };
    const withdrawn = (await as(owner).post(path, other)).json<SentStaffInvitation>();
    expect((await as(owner).get(path)).json<StaffInvitationPage>().items).toMatchObject([
      { id: withdrawn.id, sites: [{ siteName: 'Ter Beke', role: 'site_manager' }] },
    ]);
    expect((await as(owner).delete(`${path}/${withdrawn.id}`)).status).toBe(204);
    expect((await preview(api.lastInvitationToken(roger.user.email))).status).toBe(404);
  });
});

describe('residents', () => {
  it('come with a record of who agreed, and without medical details', async () => {
    const { owner, organization, siteA, jeanne } = await organizationWithSites();
    expect(jeanne).toMatchObject({
      siteName: 'Lindehof',
      consent: { givenBy: 'resident', recordedByName: 'Sofie' },
      linkedFamilyCount: 0,
    });
    const path = `/organizations/${organization.id}/residents`;
    const body = { siteId: siteA.id, displayName: 'Maria Claes', consentGivenBy: 'resident' };
    expect((await as(owner).post(path, { ...body, consentGivenBy: undefined })).status).toBe(400);
    expect((await as(owner).post(path, { ...body, diagnosis: 'iets' })).status).toBe(400);
    const change = { updatedAt: jeanne.updatedAt, medication: 'iets' };
    expect((await as(owner).patch(`/residents/${jeanne.id}`, change)).status).toBe(400);
  });

  it('are listed by name, page by page', async () => {
    const { owner, organization, siteA } = await organizationWithSites();
    for (const displayName of ['Achiel De Backer', 'Maria Claes', 'Maria Claes']) {
      await addResident(owner, organization.id, siteA.id, { displayName });
    }
    const names: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const query = `limit=2${cursor && `&cursor=${cursor}`}`;
      const response = await as(owner).get(`/organizations/${organization.id}/residents?${query}`);
      const page: ResidentPage = response.json<ResidentPage>();
      names.push(...page.items.map(({ displayName }) => displayName));
      cursor = page.nextCursor;
    }
    expect(names).toEqual([
      'Achiel De Backer',
      'Jeanne Peeters',
      'Maria Claes',
      'Maria Claes',
      'Simone Maes',
    ]);
  });

  it('lose every link when they are archived, and need new consent to come back', async () => {
    const { owner, organization, jeanne } = await organizationWithSites();
    const { admin, id: familyId } = await link(owner, jeanne.id);
    await inviteFamily(owner, jeanne.id, 'dubois@voorbeeld.be');
    const waiting = api.lastInvitationToken('dubois@voorbeeld.be');
    const path = `/residents/${jeanne.id}`;
    expect((await as(owner).delete(path)).status).toBe(204);

    const linked = await as(admin).get(`/families/${familyId}/residents`);
    expect(linked.json<LinkedResidentPage>().items).toEqual([]);
    const preview = await api.call('POST', '/link-invitations/preview', {
      body: { token: waiting },
    });
    expect(preview.status).toBe(404);
    const { updatedAt } = (await as(owner).get(path)).json<Resident>();
    const change = (body: object) => as(owner).patch(path, { updatedAt, ...body });
    expect((await change({ room: '9' })).status).toBe(409);
    expect((await change({ status: 'active' })).status).toBe(400);
    const back = await change({ status: 'active', consentGivenBy: 'representative' });
    expect(back.json()).toMatchObject({
      status: 'active',
      linkedFamilyCount: 0,
      consent: { givenBy: 'representative' },
    });
    expect(await actions(organization.tenantId, 'resident')).toEqual(
      expect.arrayContaining([
        'resident.created',
        'resident_link.consented',
        'resident.archived',
        'resident_link.revoked',
        'resident.updated',
      ]),
    );
  });
});

describe('a link with a family', () => {
  it('starts with the consent of the family, and shows nobody else', async () => {
    const { organization, jeanne, simone, manager, viewer } = await organizationWithSites();
    const first = await link(manager, jeanne.id, true);
    const second = await link(manager, jeanne.id);
    expect(first.linked).toMatchObject({
      id: jeanne.id,
      displayName: 'Jeanne Peeters',
      organizationName: 'Huize Linde',
      siteName: 'Lindehof',
      accessScope: 'content',
      organizationMayPrint: true,
    });
    expect(first.linked).not.toHaveProperty('room');
    expect(second.linked.organizationMayPrint).toBe(false);

    const { items } = (
      await as(viewer).get(`/residents/${jeanne.id}/family-links`)
    ).json<FamilyLinkPage>();
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      familyName: 'Familie Peeters',
      status: 'active',
      consentedByName: 'Lotte',
      consentVersion: '2027-01',
      revokedAt: null,
    });

    // The family reaches its own resident and no other, also not through the recipient routes.
    const family = as(first.admin);
    const base = `/families/${first.id}/residents`;
    expect((await family.get(`${base}/${jeanne.id}`)).status).toBe(200);
    const outside = await Promise.all([
      family.get(`${base}/${simone.id}`),
      family.get(`/residents/${jeanne.id}`),
      family.get(`/recipients/${jeanne.id}`),
      family.get(`/organizations/${organization.id}/residents`),
      family.get(`/families/${second.id}/residents`),
      as(manager).get(base),
      as(manager).get(`/families/${first.id}`),
    ]);
    expect(outside.map(({ status }) => status)).toEqual(outside.map(() => 404));
    expect(await actions(organization.tenantId, 'resident_link.')).toEqual([
      'resident_link.invited',
      'resident_link.consented',
      'resident_link.invited',
      'resident_link.consented',
    ]);
    expect(await actions(first.tenantId, 'resident_link.')).toEqual(['resident_link.consented']);
  });

  it.each(['organization', 'family'] as const)('ends at once for the %s', async (side) => {
    const { organization, jeanne, manager } = await organizationWithSites();
    const { admin, id: familyId, tenantId } = await link(manager, jeanne.id);
    const own = `/families/${familyId}/residents/${jeanne.id}`;
    const links = `/residents/${jeanne.id}/family-links`;
    const [active] = (await as(manager).get(links)).json<FamilyLinkPage>().items;
    const end = () =>
      side === 'family' ? as(admin).delete(own) : as(manager).delete(`${links}/${active?.id}`);
    expect((await end()).status).toBe(204);

    expect((await as(admin).get(own)).status).toBe(404);
    expect((await as(admin).get(`/families/${familyId}/residents`)).json()).toMatchObject({
      items: [],
    });
    expect((await as(manager).get(links)).json()).toMatchObject({ items: [] });
    expect((await as(manager).get(`${links}?status=revoked`)).json()).toMatchObject({
      items: [{ status: 'revoked', revokedSide: side, consentedByName: 'Lotte' }],
    });
    expect((await end()).status).toBe(404);
    for (const tenant of [organization.tenantId, tenantId]) {
      expect((await actions(tenant, 'resident_link.')).at(-1)).toBe('resident_link.revoked');
    }

    // Coming back takes a new invitation and a new consent; the earlier one stays on record.
    await inviteFamily(manager, jeanne.id, admin.user.email);
    const token = api.lastInvitationToken(admin.user.email);
    const again = { token, familyId, organizationMayPrint: false };
    expect((await as(admin).post('/link-invitations/accept', again)).status).toBe(200);
    const history = await api.database.residentFamilyLink.count({ where: { familyId } });
    expect(history).toBe(2);
  });

  it('lets the family change its mind about printing', async () => {
    const { jeanne, manager } = await organizationWithSites();
    const { admin, id: familyId, linked } = await link(manager, jeanne.id, true);
    const path = `/families/${familyId}/residents/${jeanne.id}`;
    const body = { updatedAt: linked.updatedAt, organizationMayPrint: false };
    expect((await as(admin).patch(path, body)).json()).toMatchObject({
      organizationMayPrint: false,
    });
    expect((await as(admin).patch(path, body)).status).toBe(409);
    const reader = await api.register('Karim');
    await api.addFamilyMember(familyId, reader.user.id, 'editor');
    expect((await as(reader).get(path)).status).toBe(200);
    expect((await as(reader).patch(path, body)).status).toBe(403);
    expect((await as(reader).delete(path)).status).toBe(403);
  });

  it('can only be accepted by a family admin with the invited address, once', async () => {
    const { owner, jeanne } = await organizationWithSites();
    const [family, other] = await Promise.all([familyWithAdmin(), familyWithAdmin()]);
    const { email } = family.admin.user;
    await inviteFamily(owner, jeanne.id, email);
    const token = api.lastInvitationToken(email);
    const accept = (user: AuthResponse, familyId: string) =>
      as(user).post('/link-invitations/accept', { token, familyId, organizationMayPrint: false });

    expect((await accept(other.admin, other.id)).status).toBe(404);
    expect((await accept(family.admin, other.id)).status).toBe(404);
    await api.addFamilyMember(other.id, family.admin.user.id, 'editor');
    expect((await accept(family.admin, other.id)).status).toBe(403);
    const both = await Promise.all([1, 2].map(() => accept(family.admin, family.id)));
    expect(both.map(({ status }) => status).sort()).toEqual([200, 404]);

    await inviteFamily(owner, jeanne.id, email);
    const next = api.lastInvitationToken(email);
    const body = { token: next, familyId: family.id, organizationMayPrint: false };
    expect((await as(family.admin).post('/link-invitations/accept', body)).status).toBe(409);
  });

  it('can be refused without an account, and only shows what is needed', async () => {
    const { jeanne, organization, manager } = await organizationWithSites();
    const email = `${randomUUID()}@voorbeeld.be`;
    const { id } = await inviteFamily(manager, jeanne.id, email);
    const again = await as(manager).post(`/residents/${jeanne.id}/link-invitations`, {
      email: email.toUpperCase(),
      relationshipLabel: 'Kind',
    });
    expect(again.status).toBe(409);
    const body = { token: api.lastInvitationToken(email) };
    expect((await api.call('POST', '/link-invitations/preview', { body })).json()).toEqual({
      organizationName: 'Huize Linde',
      siteName: 'Lindehof',
      residentName: 'Jeanne Peeters',
      inviterName: 'Amir',
      relationshipLabel: 'Haar kinderen',
      accessScope: 'content',
      email,
    });
    const decline = () => api.call('POST', '/link-invitations/decline', { body });
    expect((await decline()).status).toBe(204);
    expect((await decline()).status).toBe(404);
    const path = `/residents/${jeanne.id}/link-invitations`;
    const { items } = (await as(manager).get(path)).json<LinkInvitationPage>();
    expect(items).toMatchObject([{ id, status: 'declined' }]);
    expect((await as(manager).post(`${path}/${id}/resend`)).status).toBe(404);
    expect((await as(manager).delete(`${path}/${id}`)).status).toBe(204);
    expect((await as(manager).get(path)).json()).toMatchObject({ items: [] });
    expect((await actions(organization.tenantId, 'resident_link.')).slice(0, 2)).toEqual([
      'resident_link.invited',
      'resident_link.declined',
    ]);
  });

  it('is worth no more than the rights of whoever sent the invitation', async () => {
    const { owner, organization, jeanne, manager } = await organizationWithSites();
    const email = `${randomUUID()}@voorbeeld.be`;
    await inviteFamily(manager, jeanne.id, email);
    const token = api.lastInvitationToken(email);
    const preview = async () =>
      (await api.call('POST', '/link-invitations/preview', { body: { token } })).status;
    expect(await preview()).toBe(200);
    await as(owner).delete(`/organizations/${organization.id}/staff/${manager.membershipId}`);
    expect(await preview()).toBe(404);
  });

  it('keeps tokens out of the log, also when the mail fails', async () => {
    const { owner, jeanne } = await organizationWithSites();
    const email = `${randomUUID()}@voorbeeld.be`;
    const spy = vi.spyOn(api.mail, 'send').mockRejectedValueOnce(new Error(`550 ${email}`));
    const sent = await inviteFamily(owner, jeanne.id, email);
    spy.mockRestore();
    expect(sent.emailSent).toBe(false);
    expect(
      (await as(owner).post(`/residents/${jeanne.id}/link-invitations/${sent.id}/resend`)).json(),
    ).toMatchObject({ emailSent: true });
    const token = api.lastInvitationToken(email);
    await api.call('POST', '/link-invitations/preview', { body: { token } });
    const log = api.logs.join('');
    expect(log).not.toContain(token);
    expect(log).not.toContain(email);
    expect(log).not.toContain('Jeanne Peeters');
  });
});
