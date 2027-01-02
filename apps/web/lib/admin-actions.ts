'use server';

import {
  checkForm,
  startSupportRequestSchema,
  supportAccessSchema,
  supportErrors,
  supportProblems,
} from '@fgos/contracts';
import { redirect } from 'next/navigation';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';

// As in the family actions, the ids come back from the browser and the API checks every call.
const done: FormState = { errors: {}, values: {} };

export async function borrowKey(
  familyId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(
    startSupportRequestSchema,
    { familyId, reason: values.reason, minutes: Number(values.minutes) },
    supportErrors,
  );
  if (!check.ok) return { errors: check.errors, values };
  const result = await callAsUser('/admin/support-access', supportAccessSchema, {
    method: 'POST',
    body: check.data,
  });
  if (!result.ok) return refused(result, values, supportProblems) ?? done;
  redirect(`/beheer/meekijken/${result.data.id}`);
}

export async function returnKey(id: string, _previous: FormState): Promise<FormState> {
  const path = `/admin/support-access/${encodeURIComponent(id)}/end`;
  const result = await callAsUser(path, supportAccessSchema, { method: 'POST' });
  return refused(result, {}, supportProblems) ?? redirect('/beheer/meekijken');
}
