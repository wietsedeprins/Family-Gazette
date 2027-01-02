import {
  type Family,
  familyMemberPageSchema,
  familySchema,
  type LinkedResident,
  linkedResidentSchema,
  type Recipient,
  recipientSchema,
  type User,
  userSchema,
} from '@fgos/contracts';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { ZodType } from 'zod';
import { type ApiResult, callApi } from './api';
import { ACCESS_COOKIE } from './session-cookies';

/** Calls the API as the person who is logged in, and asks to log in again when that has ended. */
export async function callAsUser<T>(
  path: string,
  schema: ZodType<T>,
  change?: {
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
  },
): Promise<ApiResult<T>> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const result = await callApi(path, { ...change, accessToken, schema });
  if (!result.ok && result.status === 401) redirect('/inloggen');
  return result;
}

/** For what a page cannot do without. Someone without access sees that nothing is there. */
export async function load<T>(path: string, schema: ZodType<T>): Promise<T> {
  const result = await callAsUser(path, schema);
  if (result.ok) return result.data;
  if (result.status === 403 || result.status === 404) notFound();
  throw new Error(`The API answered ${result.status ?? 'nothing'}`);
}

export const loadFamily = (familyId: string): Promise<Family> =>
  load(`/families/${encodeURIComponent(familyId)}`, familySchema);

export async function loadManagedFamily(familyId: string): Promise<Family> {
  const family = await loadFamily(familyId);
  if (family.role !== 'family_admin') notFound();
  return family;
}

export const loadUser = (): Promise<User> => load('/me', userSchema);

export async function loadMembers(familyId: string) {
  const path = `/families/${encodeURIComponent(familyId)}/members?limit=100`;
  return (await load(path, familyMemberPageSchema)).items;
}

export async function loadRecipient(familyId: string, recipientId: string): Promise<Recipient> {
  const recipient = await load(`/recipients/${encodeURIComponent(recipientId)}`, recipientSchema);
  if (recipient.familyId !== familyId) notFound();
  return recipient;
}

export const loadLinkedResident = (familyId: string, residentId: string): Promise<LinkedResident> =>
  load(
    `/families/${encodeURIComponent(familyId)}/residents/${encodeURIComponent(residentId)}`,
    linkedResidentSchema,
  );
