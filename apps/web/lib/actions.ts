'use server';

import {
  authResponseSchema,
  checkForm,
  createTenantRequestSchema,
  describeProblem,
  loginRequestSchema,
  registerRequestSchema,
  tenantSchema,
} from '@fgos/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { callApi } from './api';
import { type FormState, readForm } from './form-state';
import {
  acceptInvitation,
  type Invitation,
  invitationPath,
  waitingInvitation,
} from './invitations';
import {
  ACCESS_COOKIE,
  INVITATION_COOKIE,
  REFRESH_COOKIE,
  sessionCookies,
  WISH_COOKIE,
} from './session-cookies';
import { waitingWish } from './wishes';

function withoutPassword(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([name]) => name !== 'password'));
}

async function signIn<T>(
  path: string,
  schema: z.ZodType<T>,
  form: FormData,
): Promise<FormState | undefined> {
  const input = readForm(form);
  const values = withoutPassword(input);
  const check = checkForm(schema, input);
  if (!check.ok) return { errors: check.errors, values };

  const result = await callApi(path, {
    method: 'POST',
    body: check.data,
    forwardedFor: (await headers()).get('x-forwarded-for'),
    schema: authResponseSchema,
  });
  if (!result.ok) return { errors: {}, problem: describeProblem(result.status), values };
  const jar = await cookies();
  for (const cookie of sessionCookies(result.data)) jar.set(cookie);
  return undefined;
}

/** Someone who came with an invitation or a present goes on with that; others to `otherwise`. */
async function continueTo(otherwise: string): Promise<never> {
  const invitation = await waitingInvitation();
  redirect(invitation ? await acceptInvitation(invitation) : ((await waitingWish()) ?? otherwise));
}

export async function register(_previous: FormState, form: FormData): Promise<FormState> {
  return (
    (await signIn('/auth/register', registerRequestSchema, form)) ?? continueTo('/families/nieuw')
  );
}

export async function login(_previous: FormState, form: FormData): Promise<FormState> {
  return (await signIn('/auth/login', loginRequestSchema, form)) ?? continueTo('/families');
}

export async function createFamily(_previous: FormState, form: FormData): Promise<FormState> {
  const values = readForm(form);
  const check = checkForm(createTenantRequestSchema, values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callApi('/tenants', {
    method: 'POST',
    body: check.data,
    accessToken: (await cookies()).get(ACCESS_COOKIE)?.value,
    schema: tenantSchema,
  });
  if (!result.ok) {
    if (result.status === 401) redirect('/inloggen');
    return { errors: {}, problem: describeProblem(result.status), values };
  }
  // Someone who needed a family to write to a resident goes back to that invitation.
  return continueTo('/families');
}

async function endSession(): Promise<void> {
  const jar = await cookies();
  await callApi('/auth/logout', {
    method: 'POST',
    accessToken: jar.get(ACCESS_COOKIE)?.value,
    schema: z.undefined(),
  });
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  jar.delete(INVITATION_COOKIE);
  jar.delete(WISH_COOKIE);
}

export async function logout(): Promise<void> {
  await endSession();
  redirect('/');
}

/** For an invitation that was sent to another address than the one that is logged in. */
export async function switchAccount(invitation: Invitation): Promise<void> {
  await endSession();
  redirect(invitationPath(invitation));
}
