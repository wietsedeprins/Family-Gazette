'use server';

import {
  checkForm,
  createDataRequestSchema,
  dataRequestSchema,
  deletionErrors,
  deletionProblems,
  exportProblems,
} from '@fgos/contracts';
import { refresh } from 'next/cache';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';

const done: FormState = { errors: {}, values: {} };

export async function askExport(_previous: FormState): Promise<FormState> {
  const result = await callAsUser('/me/data-requests', dataRequestSchema, {
    method: 'POST',
    body: { kind: 'export' },
  });
  refresh();
  return refused(result, {}, exportProblems) ?? done;
}

/** The password never goes back to the page. */
export async function askDeletion(_previous: FormState, form: FormData): Promise<FormState> {
  const { password } = readForm(form);
  const check = checkForm(createDataRequestSchema, { kind: 'deletion', password }, deletionErrors);
  if (!check.ok) return { errors: check.errors, values: {} };
  const result = await callAsUser('/me/data-requests', dataRequestSchema, {
    method: 'POST',
    body: check.data,
  });
  if (result.ok || result.status === 409) refresh();
  return refused(result, {}, deletionProblems) ?? done;
}

export async function keepAccount(id: string, _previous: FormState): Promise<FormState> {
  const path = `/me/data-requests/${encodeURIComponent(id)}/cancel`;
  const result = await callAsUser(path, dataRequestSchema, { method: 'POST' });
  refresh();
  return refused(result, {}, { 409: 'Dit kan niet meer. Je account wordt al verwijderd.' }) ?? done;
}
