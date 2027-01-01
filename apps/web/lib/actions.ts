'use server';

import {
  authResponseSchema,
  checkForm,
  createTenantRequestSchema,
  describeProblem,
  type FieldErrors,
  loginRequestSchema,
  registerRequestSchema,
  tenantSchema,
} from '@fgos/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { callApi } from './api';
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookies } from './session-cookies';

export interface FormState {
  errors: FieldErrors;
  problem?: string;
  /** What was typed, so a refused form does not come back empty. Never holds the password. */
  values: Record<string, string>;
}

function readForm(form: FormData): Record<string, string> {
  const texts = [...form].filter((entry): entry is [string, string] => {
    return typeof entry[1] === 'string' && !entry[0].startsWith('$');
  });
  return Object.fromEntries(texts);
}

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

export async function register(_previous: FormState, form: FormData): Promise<FormState> {
  return (
    (await signIn('/auth/register', registerRequestSchema, form)) ?? redirect('/families/nieuw')
  );
}

export async function login(_previous: FormState, form: FormData): Promise<FormState> {
  return (await signIn('/auth/login', loginRequestSchema, form)) ?? redirect('/families');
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
  redirect('/families');
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  await callApi('/auth/logout', {
    method: 'POST',
    accessToken: jar.get(ACCESS_COOKIE)?.value,
    schema: z.undefined(),
  });
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  redirect('/');
}
