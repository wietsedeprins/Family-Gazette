'use server';

import {
  decisionProblems,
  layoutProblems,
  layoutRunSchema,
  requestLayoutSchema,
  tenantSchema,
  type Translation,
  translationListSchema,
  translationProblems,
  translationSchema,
  updateTranslationRequestSchema,
} from '@fgos/contracts';
import { refresh } from 'next/cache';
import type { ApiResult } from './api';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';

// As in the family actions, the ids come back from the browser and the API checks every call.
const part = encodeURIComponent;

/** Shows the page as it is now, also after a refusal: then something else changed it. */
function shown(
  result: ApiResult<unknown>,
  problems: Record<number, string>,
  values: Record<string, string> = {},
): FormState {
  refresh();
  return refused(result, values, problems) ?? { errors: {}, values: {} };
}

/** Asks for the messages one after the other, and stops at the first that is refused. */
export async function translate(
  messageIds: string[],
  locale: string,
  again: boolean,
  _previous: FormState,
): Promise<FormState> {
  let result: ApiResult<unknown> = { ok: true, data: undefined };
  for (const id of messageIds.slice(0, 20)) {
    result = await callAsUser(`/messages/${part(id)}/translations`, translationListSchema, {
      method: 'POST',
      body: { targetLocales: [locale], again },
    });
    if (!result.ok) break;
  }
  return shown(result, translationProblems);
}

type Seen = Pick<Translation, 'id' | 'updatedAt'>;

export async function review(
  { id, updatedAt }: Seen,
  decision: 'approve' | 'withdraw',
  _previous: FormState,
): Promise<FormState> {
  const path = `/translations/${part(id)}/${decision}`;
  const result = await callAsUser(path, translationSchema, {
    method: 'POST',
    body: { updatedAt },
  });
  return shown(result, translationProblems);
}

export async function improve(
  { id, updatedAt }: Seen,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = updateTranslationRequestSchema.safeParse({ body: values.body, updatedAt });
  if (!check.success) return { errors: {}, problem: translationProblems[400], values };
  const result = await callAsUser(`/translations/${part(id)}`, translationSchema, {
    method: 'PATCH',
    body: check.data,
  });
  return shown(result, translationProblems, values);
}

export async function suggestLayout(
  familyId: string,
  recipientId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = requestLayoutSchema.safeParse({ ...values, recipientId });
  if (!check.success) return { errors: {}, problem: layoutProblems[400], values };
  const path = `/families/${part(familyId)}/layout-suggestions`;
  const result = await callAsUser(path, layoutRunSchema, { method: 'POST', body: check.data });
  return shown(result, layoutProblems, values);
}

export async function decide(
  suggestionId: string,
  decision: 'accept' | 'reject',
  _previous: FormState,
): Promise<FormState> {
  const path = `/layout-suggestions/${part(suggestionId)}/${decision}`;
  return shown(await callAsUser(path, layoutRunSchema, { method: 'POST' }), decisionProblems);
}

export async function allowOutsideHelp(
  tenantId: string,
  externalAiEnabled: boolean,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(`/tenants/${part(tenantId)}`, tenantSchema, {
    method: 'PATCH',
    body: { externalAiEnabled },
  });
  return shown(result, { 403: 'Alleen wie het account beheert, kan dit veranderen.' });
}
