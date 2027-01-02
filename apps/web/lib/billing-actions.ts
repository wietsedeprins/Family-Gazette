'use server';

import {
  checkForm,
  checkGiftForm,
  choosePlanRequestSchema,
  completeMockPaymentRequestSchema,
  describeProblem,
  giftCheckoutSchema,
  giftCodeProblems,
  giftCodeRequestSchema,
  giftProblems,
  idempotencyKeySchema,
  mockPaymentSchema,
  planChoiceSchema,
  planProblems,
  redeemGiftRequestSchema,
  redeemProblems,
  subscriptionOverviewSchema,
} from '@fgos/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { callApi } from './api';
import { previewGift } from './billing-api';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';
import { ACCESS_COOKIE, WISH_COOKIE, wishCookie } from './session-cookies';
import { waitingGift } from './wishes';

// As in the family actions, the ids come back from the browser and the API checks every call.
const part = encodeURIComponent;
const garden = (familyId: string) => `/families/${part(familyId)}/abonnement`;
const done: FormState = { errors: {}, values: {} };

/** `key` belongs to this button, so that pressing it again after a hitch gives one payment. */
export async function choosePlan(
  choice: { familyId: string; planCode: string; interval: 'month' | 'year' },
  key: string,
): Promise<FormState> {
  const check = checkForm(choosePlanRequestSchema, choice);
  const known = idempotencyKeySchema.safeParse(key);
  if (!check.ok || !known.success) {
    return { errors: {}, problem: describeProblem(400, planProblems), values: {} };
  }
  const path = `/families/${part(choice.familyId)}/subscription`;
  const result = await callAsUser(path, planChoiceSchema, {
    method: 'POST',
    body: check.data,
    idempotencyKey: known.data,
  });
  if (!result.ok) return refused(result, {}, planProblems) ?? done;
  redirect(result.data.checkoutUrl ?? garden(choice.familyId));
}

export async function stopPlan(familyId: string, _previous: FormState): Promise<FormState> {
  const path = `/families/${part(familyId)}/subscription/cancel`;
  const result = await callAsUser(path, subscriptionOverviewSchema, { method: 'POST' });
  return refused(result, {}, planProblems) ?? redirect(garden(familyId));
}

export async function giveGift(key: string, form: FormData): Promise<FormState> {
  const values = readForm(form);
  const check = checkGiftForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const known = idempotencyKeySchema.safeParse(key);
  if (!known.success) {
    return { errors: {}, problem: describeProblem(400, giftProblems), values };
  }
  const result = await callAsUser('/gifts', giftCheckoutSchema, {
    method: 'POST',
    body: check.data,
    idempotencyKey: known.data,
  });
  if (!result.ok) return refused(result, values, giftProblems) ?? done;
  redirect(result.data.checkoutUrl);
}

/** Looks whether a code works, and keeps it while somebody logs in or makes an account. */
export async function openGift(_previous: FormState, form: FormData): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(giftCodeRequestSchema, values);
  if (!check.ok) return { errors: {}, problem: describeProblem(400, giftCodeProblems), values };
  const found = await previewGift(check.data.code);
  if (!found.ok) return refused(found, values, giftCodeProblems) ?? done;
  (await cookies()).set(wishCookie({ kind: 'uitpakken', code: check.data.code }));
  redirect('/cadeau/uitpakken');
}

export async function redeemGift(_previous: FormState, form: FormData): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(redeemGiftRequestSchema, {
    code: await waitingGift(),
    familyId: values.familyId,
  });
  if (!check.ok) return { errors: {}, problem: describeProblem(404, redeemProblems), values };
  const result = await callAsUser('/gifts/redeem', subscriptionOverviewSchema, {
    method: 'POST',
    body: check.data,
  });
  if (!result.ok) return refused(result, values, redeemProblems) ?? done;
  (await cookies()).delete(WISH_COOKIE);
  redirect(`${garden(check.data.familyId)}?uitgepakt=1`);
}

/** Who has to log in first comes back to this by itself. */
export async function signInForGift(wish: 'geven' | 'uitpakken', form: FormData): Promise<void> {
  const jar = await cookies();
  // The packet that somebody is unpacking is in the cookie already.
  if (wish === 'geven') jar.set(wishCookie({ kind: 'geven' }));
  const signedIn = jar.has(ACCESS_COOKIE);
  if (signedIn) redirect(`/cadeau/${wish}`);
  redirect(form.get('account') === 'bestaand' ? '/inloggen' : '/account-maken');
}

export async function putGiftAway(): Promise<void> {
  (await cookies()).delete(WISH_COOKIE);
  redirect('/families');
}

/** On the page of the pretended payment company, which knows nobody. */
export async function finishMockPayment(
  id: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const check = checkForm(completeMockPaymentRequestSchema, readForm(form));
  if (!check.ok) return { errors: {}, problem: describeProblem(undefined), values: {} };
  const result = await callApi(`/mock-payments/${part(id)}`, {
    method: 'POST',
    body: check.data,
    schema: mockPaymentSchema,
  });
  if (!result.ok) return refused(result, {}, { 404: 'Deze proefbetaling is er niet.' }) ?? done;
  redirect(result.data.returnUrl ?? '/families');
}
