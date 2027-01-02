'use server';

import {
  birthdayProblems,
  birthdaySchema,
  changedElsewhere,
  checkBirthdayForm,
  closingDayFrom,
  closingSchema,
  familySchema,
  fullCalendar,
} from '@fgos/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';

const part = encodeURIComponent;
const calendar = (familyId: string) => `/families/${part(familyId)}/verjaardagen`;

export async function addBirthday(
  familyId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkBirthdayForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(`/families/${part(familyId)}/birthdays`, birthdaySchema, {
    method: 'POST',
    body: check.data,
  });
  return (
    refused(result, values, { ...birthdayProblems, 409: fullCalendar }) ??
    redirect(`${calendar(familyId)}?taart=${part(check.data.name)}`)
  );
}

export async function changeBirthday(
  familyId: string,
  birthdayId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkBirthdayForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser(`/birthdays/${part(birthdayId)}`, birthdaySchema, {
    method: 'PATCH',
    body: { ...check.data, updatedAt },
  });
  return (
    refused(result, values, { ...birthdayProblems, 409: changedElsewhere }) ??
    redirect(calendar(familyId))
  );
}

export async function removeBirthday(
  familyId: string,
  birthdayId: string,
  _previous: FormState,
): Promise<FormState> {
  const path = `/birthdays/${part(birthdayId)}`;
  const result = await callAsUser(path, z.undefined(), { method: 'DELETE' });
  return refused(result, {}, birthdayProblems) ?? redirect(calendar(familyId));
}

export async function setClosingMail(
  familyId: string,
  mailMe: boolean,
  _previous: FormState,
): Promise<FormState> {
  const path = `/families/${part(familyId)}/closing/mail`;
  const result = await callAsUser(path, closingSchema, { method: 'PUT', body: { mailMe } });
  return refused(result, {}) ?? redirect(`${calendar(familyId)}#mail`);
}

export async function changeClosingDay(
  familyId: string,
  updatedAt: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const result = await callAsUser(`/families/${part(familyId)}`, familySchema, {
    method: 'PATCH',
    body: { closingDay: closingDayFrom(values.closingDay), updatedAt },
  });
  return (
    refused(result, values, { 409: changedElsewhere }) ?? redirect(`/families/${part(familyId)}`)
  );
}
