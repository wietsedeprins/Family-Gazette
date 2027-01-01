'use server';

import {
  alreadyInvitedFamily,
  alreadyLinked,
  alreadyStaff,
  changedElsewhere,
  checkConsentForm,
  checkForm,
  checkOrganizationForm,
  checkResidentChangeForm,
  checkResidentForm,
  checkSiteForm,
  checkStaffInvitationForm,
  checkStaffSitesForm,
  createLinkInvitationRequestSchema,
  describeProblem,
  lastOwner,
  linkedResidentSchema,
  managersOnly,
  organizationSchema,
  type Resident,
  residentSchema,
  sentLinkInvitationSchema,
  sentStaffInvitationSchema,
  type Site,
  siteNotEmpty,
  siteSchema,
  staffMemberSchema,
} from '@fgos/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { callApi } from './api';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';
import { invitationPath } from './invitations';
import { INVITATION_COOKIE, invitationCookie } from './session-cookies';

// As in the family actions, the ids come back from the browser and the API checks every call.
const part = encodeURIComponent;
const house = (organizationId: string) => `/organisaties/${part(organizationId)}`;
const room = (organizationId: string, residentId: string) =>
  `${house(organizationId)}/bewoners/${part(residentId)}`;
const posted = (emailSent: boolean) => (emailSent ? 'verstuurd' : 'mislukt');

const ordinary = { 403: managersOnly, 409: changedElsewhere };
const tooOften = 'Deze uitnodiging is vandaag al vaak verstuurd. Probeer het morgen opnieuw.';

export async function changeOrganization(
  organizationId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkOrganizationForm(values, updatedAt);
  if (!check.ok) return { errors: check.errors, values };
  const path = `/organizations/${part(organizationId)}`;
  const result = await callAsUser(path, organizationSchema, { method: 'PATCH', body: check.data });
  return refused(result, values, ordinary) ?? redirect(house(organizationId));
}

export async function addSite(
  organizationId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkSiteForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const path = `/organizations/${part(organizationId)}/sites`;
  const result = await callAsUser(path, siteSchema, { method: 'POST', body: check.data });
  if (!result.ok) {
    return { errors: {}, problem: describeProblem(result.status, ordinary), values };
  }
  redirect(`${house(organizationId)}?huis=${result.data.id}`);
}

export async function changeSite(
  organizationId: string,
  siteId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkSiteForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const path = `/organizations/${part(organizationId)}/sites/${part(siteId)}`;
  const body = { ...check.data, updatedAt };
  const result = await callAsUser(path, siteSchema, { method: 'PATCH', body });
  return (
    refused(result, values, ordinary) ?? redirect(`${house(organizationId)}?huis=${part(siteId)}`)
  );
}

export async function changeSiteStatus(
  organizationId: string,
  siteId: string,
  updatedAt: string,
  status: Site['status'],
  _previous: FormState,
): Promise<FormState> {
  const path = `/organizations/${part(organizationId)}/sites/${part(siteId)}`;
  const body = { status, updatedAt };
  const result = await callAsUser(path, siteSchema, { method: 'PATCH', body });
  const own = { 403: managersOnly, 409: status === 'archived' ? siteNotEmpty : changedElsewhere };
  return refused(result, {}, own) ?? redirect(house(organizationId));
}

export async function addResident(
  organizationId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkResidentForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const path = `/organizations/${part(organizationId)}/residents`;
  const result = await callAsUser(path, residentSchema, { method: 'POST', body: check.data });
  if (!result.ok) {
    return { errors: {}, problem: describeProblem(result.status, ordinary), values };
  }
  redirect(room(organizationId, result.data.id));
}

export async function changeResident(
  organizationId: string,
  residentId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkResidentChangeForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(`/residents/${part(residentId)}`, residentSchema, {
    method: 'PATCH',
    body: { ...check.data, updatedAt },
  });
  return refused(result, values, ordinary) ?? redirect(room(organizationId, residentId));
}

export async function changeResidentStatus(
  organizationId: string,
  residentId: string,
  updatedAt: string,
  status: Exclude<Resident['status'], 'archived'>,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(`/residents/${part(residentId)}`, residentSchema, {
    method: 'PATCH',
    body: { status, updatedAt },
  });
  return refused(result, {}, ordinary) ?? redirect(room(organizationId, residentId));
}

export async function archiveResident(
  organizationId: string,
  residentId: string,
  siteId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/residents/${part(residentId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return refused(result, {}, ordinary) ?? redirect(`${house(organizationId)}?huis=${part(siteId)}`);
}

/** The earlier consent ended when the resident left, so this needs a new one. */
export async function bringBackResident(
  organizationId: string,
  residentId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkConsentForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(`/residents/${part(residentId)}`, residentSchema, {
    method: 'PATCH',
    body: { ...check.data, status: 'active', updatedAt },
  });
  const closed = 'Dit huis is gesloten, of iemand anders heeft dit net gewijzigd.';
  return (
    refused(result, values, { ...ordinary, 400: closed, 409: closed }) ??
    redirect(room(organizationId, residentId))
  );
}

export async function inviteFamily(
  organizationId: string,
  residentId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(createLinkInvitationRequestSchema, values, {
    relationshipLabel: 'Vul in wat deze familie van de bewoner is, zoals kinderen.',
  });
  if (!check.ok) return { errors: check.errors, values };
  const path = `/residents/${part(residentId)}/link-invitations`;
  const result = await callAsUser(path, sentLinkInvitationSchema, {
    method: 'POST',
    body: check.data,
  });
  if (!result.ok) {
    const own = { 403: managersOnly, 409: alreadyInvitedFamily };
    return { errors: {}, problem: describeProblem(result.status, own), values };
  }
  redirect(`${room(organizationId, residentId)}?post=${posted(result.data.emailSent)}`);
}

export async function resendFamilyInvitation(
  organizationId: string,
  residentId: string,
  invitationId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/residents/${part(residentId)}/link-invitations/${part(invitationId)}/resend`;
  const result = await callAsUser(path, sentLinkInvitationSchema, { method: 'POST' });
  if (!result.ok) {
    const own = { ...ordinary, 429: tooOften };
    return { errors: {}, problem: describeProblem(result.status, own), values: {} };
  }
  redirect(`${room(organizationId, residentId)}?post=${posted(result.data.emailSent)}`);
}

export async function revokeFamilyInvitation(
  organizationId: string,
  residentId: string,
  invitationId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/residents/${part(residentId)}/link-invitations/${part(invitationId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return (
    refused(result, {}, ordinary) ??
    redirect(`${room(organizationId, residentId)}?post=ingetrokken`)
  );
}

export async function endFamilyLink(
  organizationId: string,
  residentId: string,
  linkId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/residents/${part(residentId)}/family-links/${part(linkId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return (
    refused(result, {}, ordinary) ?? redirect(`${room(organizationId, residentId)}?post=gestopt`)
  );
}

export async function inviteStaff(
  organizationId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkStaffInvitationForm(values);
  if (!check.ok) return { errors: check.errors, problem: check.errors.sites, values };
  const path = `/organizations/${part(organizationId)}/staff-invitations`;
  const result = await callAsUser(path, sentStaffInvitationSchema, {
    method: 'POST',
    body: check.data,
  });
  if (!result.ok) {
    const own = { 403: managersOnly, 409: alreadyStaff };
    return { errors: {}, problem: describeProblem(result.status, own), values };
  }
  redirect(`${house(organizationId)}?post=${posted(result.data.emailSent)}#balie`);
}

export async function resendStaffInvitation(
  organizationId: string,
  invitationId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/organizations/${part(organizationId)}/staff-invitations/${part(invitationId)}/resend`;
  const result = await callAsUser(path, sentStaffInvitationSchema, { method: 'POST' });
  if (!result.ok) {
    const own = { ...ordinary, 429: tooOften };
    return { errors: {}, problem: describeProblem(result.status, own), values: {} };
  }
  redirect(`${house(organizationId)}?post=${posted(result.data.emailSent)}#balie`);
}

export async function revokeStaffInvitation(
  organizationId: string,
  invitationId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/organizations/${part(organizationId)}/staff-invitations/${part(invitationId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return (
    refused(result, {}, ordinary) ?? redirect(`${house(organizationId)}?post=ingetrokken#balie`)
  );
}

export async function changeStaffSites(
  organizationId: string,
  memberId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkStaffSitesForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const path = `/organizations/${part(organizationId)}/staff/${part(memberId)}/sites`;
  const result = await callAsUser(path, staffMemberSchema, { method: 'PUT', body: check.data });
  return refused(result, values, ordinary) ?? redirect(`${house(organizationId)}#balie`);
}

export async function removeStaff(
  organizationId: string,
  memberId: string,
  next: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/organizations/${part(organizationId)}/staff/${part(memberId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return refused(result, {}, { 403: managersOnly, 409: lastOwner }) ?? redirect(next);
}

/** First a family of one's own, and then back to this invitation. */
export async function hangLetterbox(token: string): Promise<void> {
  (await cookies()).set(invitationCookie({ kind: 'bewoner', token }));
  redirect('/families/nieuw');
}

export async function acceptResident(
  token: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const { familyId = '' } = values;
  if (values.agrees !== 'on') {
    return { errors: { agrees: 'Vink dit aan als jullie willen meedoen.' }, values };
  }
  const result = await callAsUser('/link-invitations/accept', linkedResidentSchema, {
    method: 'POST',
    body: { token, familyId, organizationMayPrint: values.organizationMayPrint === 'on' },
  });
  if (!result.ok) {
    const own = {
      404: 'Deze uitnodiging werkt niet meer. Vraag een nieuwe aan het huis.',
      409: alreadyLinked,
    };
    return { errors: {}, problem: describeProblem(result.status, own), values };
  }
  (await cookies()).delete(INVITATION_COOKIE);
  redirect(`/families/${part(familyId)}/bewoners/${result.data.id}`);
}

/** Works without an account. */
export async function declineResident(token: string, _previous: FormState): Promise<FormState> {
  const result = await callApi('/link-invitations/decline', {
    method: 'POST',
    body: { token },
    forwardedFor: (await headers()).get('x-forwarded-for'),
    schema: z.undefined(),
  });
  if (!result.ok) return { errors: {}, problem: describeProblem(result.status), values: {} };
  (await cookies()).delete(INVITATION_COOKIE);
  redirect(`${invitationPath({ kind: 'bewoner', token })}?bedankt=1`);
}
