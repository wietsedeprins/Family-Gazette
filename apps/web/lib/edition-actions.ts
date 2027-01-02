'use server';

import {
  arrangePageProblems,
  arrangePageRequestSchema,
  checkForm,
  composeEditionProblems,
  composeEditionRequestSchema,
  createEditionProblems,
  createEditionRequestSchema,
  describeProblem,
  type EditionDetail,
  editionDetailSchema,
  editionProblems,
} from '@fgos/contracts';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';

// As in the family actions, the ids come back from the browser and the API checks every call.
const part = encodeURIComponent;
const post = (path: string, body?: unknown) =>
  callAsUser(path, editionDetailSchema, { method: 'POST', ...(body !== undefined && { body }) });
const done: FormState = { errors: {}, values: {} };

const shownAt = ({ familyId, id, recipient }: EditionDetail) =>
  `/families/${part(familyId)}/kiosk?${new URLSearchParams({ voor: recipient.id, krant: id })}`;

/** Makes an edition and has its pages made right away. */
export async function createEdition(
  familyId: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const { title, ...rest } = readForm(form);
  const values = { ...rest, title: title ?? '' };
  const check = checkForm(createEditionRequestSchema, { ...rest, ...(title?.trim() && { title }) });
  if (!check.ok)
    return { errors: {}, problem: describeProblem(400, createEditionProblems), values };
  const created = await post(`/families/${part(familyId)}/editions`, check.data);
  if (!created.ok) {
    return refused(created, values, createEditionProblems) ?? done;
  }
  const composed = await post(`/editions/${part(created.data.id)}/compose`, {});
  if (!composed.ok) {
    // Nothing was made yet, so nobody needs to find an empty one at the kiosk.
    await post(`/editions/${part(created.data.id)}/cancel`);
    return refused(composed, values, composeEditionProblems) ?? done;
  }
  redirect(shownAt(composed.data));
}

/** Composing again gives the next version, with an address of its own. */
export async function composeEdition(
  id: string,
  _previous: FormState,
  form?: FormData,
): Promise<FormState> {
  const values = form ? readForm(form) : {};
  const { title, grouping } = values;
  const check = composeEditionRequestSchema.safeParse({
    ...(title !== undefined && { title: title.trim() || null }),
    ...(grouping && { grouping }),
  });
  if (!check.success)
    return { errors: {}, problem: describeProblem(400, composeEditionProblems), values };
  const result = await post(`/editions/${part(id)}/compose`, check.data);
  if (result.ok) redirect(shownAt(result.data));
  refresh();
  return refused(result, values, composeEditionProblems) ?? done;
}

/** Hangs one page in another way. Without an arrangement the gazette chooses by itself again. */
export async function arrangePage(
  { id, page, updatedAt }: { id: string; page: number; updatedAt: string },
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const { arrangement } = readForm(form);
  const check = arrangePageRequestSchema.safeParse({ arrangement: arrangement || null, updatedAt });
  if (!check.success) return { errors: {}, problem: describeProblem(400, {}), values: {} };
  const path = `/editions/${part(id)}/pages/${Number(page)}/arrangement`;
  const result = await callAsUser(path, editionDetailSchema, { method: 'PUT', body: check.data });
  if (result.ok) redirect(shownAt(result.data));
  return refused(result, {}, arrangePageProblems) ?? done;
}

export async function reopenEdition(id: string, _previous: FormState): Promise<FormState> {
  const result = await post(`/editions/${part(id)}/reopen`);
  if (result.ok) redirect(shownAt(result.data));
  refresh();
  return refused(result, {}, editionProblems) ?? done;
}

/** With the version that was on the screen, so nobody approves pages that they did not see. */
export async function approveEdition(
  { id, updatedAt }: { id: string; updatedAt: string },
  _previous: FormState,
): Promise<FormState> {
  const result = await post(`/editions/${part(id)}/approve`, { updatedAt });
  refresh();
  return refused(result, {}, editionProblems) ?? done;
}

export async function renderEdition(id: string, _previous: FormState): Promise<FormState> {
  const result = await post(`/editions/${part(id)}/render`);
  refresh();
  return refused(result, {}, editionProblems) ?? done;
}

export async function cancelEdition(id: string, _previous: FormState): Promise<FormState> {
  const result = await post(`/editions/${part(id)}/cancel`);
  refresh();
  return refused(result, {}, editionProblems) ?? done;
}
