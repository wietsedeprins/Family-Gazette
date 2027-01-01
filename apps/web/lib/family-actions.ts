'use server';

import {
  alreadyInvited,
  changedElsewhere,
  changeFamilyRoleRequestSchema,
  checkForm,
  checkRecipientForm,
  createFamilyInvitationRequestSchema,
  describeProblem,
  familyMemberSchema,
  familySchema,
  lastAdmin,
  linkedResidentSchema,
  recipientSchema,
  sentFamilyInvitationSchema,
  updateFamilyRequestSchema,
} from '@fgos/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';
import { acceptInvitation, type Invitation } from './invitations';
import { ACCESS_COOKIE, invitationCookie } from './session-cookies';

// The ids are bound to the forms by the pages. They come back from the browser, so the API checks
// on every call whether this person may do this.
const part = encodeURIComponent;
const street = (familyId: string) => `/families/${part(familyId)}`;

export async function addRecipient(
  familyId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkRecipientForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(`${street(familyId)}/recipients`, recipientSchema, {
    method: 'POST',
    body: check.data,
  });
  return refused(result, values) ?? redirect(street(familyId));
}

export async function changeRecipient(
  familyId: string,
  recipientId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkRecipientForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(`/recipients/${part(recipientId)}`, recipientSchema, {
    method: 'PATCH',
    body: { ...check.data, updatedAt },
  });
  return refused(result, values, { 409: changedElsewhere }) ?? redirect(street(familyId));
}

export async function stopDelivery(
  familyId: string,
  recipientId: string,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(`/recipients/${part(recipientId)}`, z.undefined(), {
    method: 'DELETE',
  });
  return refused(result, {}, { 409: changedElsewhere }) ?? redirect(street(familyId));
}

export async function resumeDelivery(
  familyId: string,
  recipientId: string,
  updatedAt: string,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(`/recipients/${part(recipientId)}`, recipientSchema, {
    method: 'PATCH',
    body: { status: 'active', updatedAt },
  });
  return refused(result, {}, { 409: changedElsewhere }) ?? redirect(street(familyId));
}

export async function invite(
  familyId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(createFamilyInvitationRequestSchema, values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(`${street(familyId)}/invitations`, sentFamilyInvitationSchema, {
    method: 'POST',
    body: check.data,
  });
  if (!result.ok) {
    return { errors: {}, problem: describeProblem(result.status, { 409: alreadyInvited }), values };
  }
  redirect(`${street(familyId)}?post=${result.data.emailSent ? 'verstuurd' : 'mislukt'}#redactie`);
}

export async function resendInvitation(
  familyId: string,
  invitationId: string,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(
    `${street(familyId)}/invitations/${part(invitationId)}/resend`,
    sentFamilyInvitationSchema,
    { method: 'POST' },
  );
  if (!result.ok) {
    const tooOften = 'Deze uitnodiging is vandaag al vaak verstuurd. Probeer het morgen opnieuw.';
    return {
      errors: {},
      problem: describeProblem(result.status, { 429: tooOften }),
      values: {},
    };
  }
  redirect(`${street(familyId)}?post=${result.data.emailSent ? 'verstuurd' : 'mislukt'}#redactie`);
}

export async function revokeInvitation(
  familyId: string,
  invitationId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `${street(familyId)}/invitations/${part(invitationId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return refused(result, {}) ?? redirect(`${street(familyId)}?post=ingetrokken#redactie`);
}

export async function changeRole(
  familyId: string,
  memberId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(changeFamilyRoleRequestSchema, values);
  if (!check.ok) return { errors: check.errors, values };
  const path = `${street(familyId)}/members/${part(memberId)}`;
  const result = await callAsUser(path, familyMemberSchema, { method: 'PATCH', body: check.data });
  return refused(result, values, { 409: lastAdmin }) ?? redirect(`${street(familyId)}#redactie`);
}

export async function removeMember(
  familyId: string,
  memberId: string,
  next: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `${street(familyId)}/members/${part(memberId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return refused(result, {}, { 409: lastAdmin }) ?? redirect(next);
}

export async function renameFamily(
  familyId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(updateFamilyRequestSchema, { name: values.name, updatedAt });
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(street(familyId), familySchema, {
    method: 'PATCH',
    body: check.data,
  });
  return refused(result, values, { 409: changedElsewhere }) ?? redirect(street(familyId));
}

export async function changeFamilyStatus(
  familyId: string,
  updatedAt: string,
  status: 'active' | 'paused' | 'archived',
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(street(familyId), familySchema, {
    method: 'PATCH',
    body: { status, updatedAt },
  });
  const next = status === 'archived' ? '/families' : street(familyId);
  return refused(result, {}, { 409: changedElsewhere }) ?? redirect(next);
}

export async function changePrinting(
  familyId: string,
  residentId: string,
  updatedAt: string,
  organizationMayPrint: boolean,
  _previous: FormState,
): Promise<FormState> {
  const path = `${street(familyId)}/residents/${part(residentId)}`;
  const result = await callAsUser(path, linkedResidentSchema, {
    method: 'PATCH',
    body: { organizationMayPrint, updatedAt },
  });
  return (
    refused(result, {}, { 409: changedElsewhere }) ??
    redirect(`${street(familyId)}/bewoners/${part(residentId)}`)
  );
}

export async function stopWriting(
  familyId: string,
  residentId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `${street(familyId)}/residents/${part(residentId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return refused(result, {}) ?? redirect(street(familyId));
}

/** Who is logged in joins at once; others first make an account, or log in. */
export async function answerInvitation(invitation: Invitation, form: FormData): Promise<void> {
  const jar = await cookies();
  if (jar.has(ACCESS_COOKIE)) redirect(await acceptInvitation(invitation));
  jar.set(invitationCookie(invitation));
  redirect(form.get('account') === 'bestaand' ? '/inloggen' : '/account-maken');
}
