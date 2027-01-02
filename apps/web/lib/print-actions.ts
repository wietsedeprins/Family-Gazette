'use server';

import {
  checkForm,
  createPrintOrderRequestSchema,
  describeProblem,
  idempotencyKeySchema,
  printOrderProblems,
  printOrderSchema,
  type ProductionOrder,
  productionOrderSchema,
  productionProblems,
  reportProgressRequestSchema,
} from '@fgos/contracts';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';

// As in the family actions, the ids come back from the browser and the API checks every call.
const part = encodeURIComponent;
const done: FormState = { errors: {}, values: {} };

/** `key` belongs to this form, so that sending it again after a hitch gives no second parcel. */
export async function orderPrint(
  edition: { familyId: string; id: string; key: string },
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(createPrintOrderRequestSchema, {
    recipientId: values.recipientId,
    copies: Number(values.copies),
    notify: values.notify === 'on',
  });
  const key = idempotencyKeySchema.safeParse(edition.key);
  if (!check.ok || !key.success) {
    return { errors: {}, problem: describeProblem(400, printOrderProblems), values };
  }
  const result = await callAsUser(`/editions/${part(edition.id)}/print-orders`, printOrderSchema, {
    method: 'POST',
    body: check.data,
    idempotencyKey: key.data,
  });
  if (!result.ok) return refused(result, values, printOrderProblems) ?? done;
  redirect(
    `/families/${part(edition.familyId)}/kiosk/${part(edition.id)}?bestelling=${result.data.id}`,
  );
}

export async function cancelPrint(id: string, _previous: FormState): Promise<FormState> {
  const path = `/print-orders/${part(id)}/cancel`;
  const result = await callAsUser(path, printOrderSchema, { method: 'POST' });
  refresh();
  return refused(result, {}, printOrderProblems) ?? done;
}

export async function setPrintNews(
  id: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const body = { notify: form.get('notify') === 'on' };
  const path = `/print-orders/${part(id)}`;
  const result = await callAsUser(path, printOrderSchema, { method: 'PATCH', body });
  refresh();
  return refused(result, {}, printOrderProblems) ?? done;
}

const change = async (id: string, step: string, body?: unknown): Promise<FormState> => {
  const path = `/admin/print-orders/${part(id)}/${step}`;
  const result = await callAsUser(path, productionOrderSchema, {
    method: 'POST',
    ...(body !== undefined && { body }),
  });
  refresh();
  return refused(result, {}, productionProblems) ?? done;
};

/** What our own people finished. Only a parcel that leaves can have a code to follow it. */
export async function reportProgress(
  { id, status }: { id: string; status: ProductionOrder['nextSteps'][number] },
  _previous: FormState,
  form?: FormData,
): Promise<FormState> {
  const values = form ? readForm(form) : {};
  const filled = Object.fromEntries(
    Object.entries(values).filter(([, value]) => value.trim() !== ''),
  );
  const check = checkForm(reportProgressRequestSchema, { ...filled, status });
  if (!check.ok) return { errors: {}, problem: describeProblem(400, productionProblems), values };
  return { ...(await change(id, 'progress', check.data)), values };
}

export const retryPrint = async (id: string, _previous: FormState): Promise<FormState> =>
  change(id, 'retry');

export const movePrint = async (
  { id, provider }: { id: string; provider: ProductionOrder['provider'] },
  _previous: FormState,
): Promise<FormState> => change(id, 'assign', { provider });
