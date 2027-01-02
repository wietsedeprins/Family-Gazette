'use server';

import {
  createMessageRequestSchema,
  type CreateUploadRequest,
  emptyMessage,
  type Media,
  mediaSchema,
  type Message,
  type PhotoEdit,
  type PhotoEditState,
  photoEditStateSchema,
  messageProblems,
  messageSchema,
  type UploadIntent,
  uploadIntentSchema,
} from '@fgos/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ApiResult } from './api';
import { callAsUser } from './family-api';
import { type FormState, readForm, refused } from './form-state';

// As in the family actions, the ids come back from the browser and the API checks every call.
const part = encodeURIComponent;
const line = (familyId: string) => `/families/${part(familyId)}/berichten`;

export async function requestUpload(
  familyId: string,
  upload: CreateUploadRequest,
): Promise<ApiResult<UploadIntent>> {
  return callAsUser(`/families/${part(familyId)}/media`, uploadIntentSchema, {
    method: 'POST',
    body: upload,
  });
}

export async function completeUpload(mediaId: string): Promise<ApiResult<Media>> {
  return callAsUser(`/media/${part(mediaId)}/complete`, mediaSchema, { method: 'POST' });
}

export async function checkUpload(mediaId: string): Promise<ApiResult<Media>> {
  return callAsUser(`/media/${part(mediaId)}`, mediaSchema);
}

/** The photo as it was sent, and what was changed on it before. */
export async function openPhoto(mediaId: string): Promise<ApiResult<PhotoEditState>> {
  return callAsUser(`/media/${part(mediaId)}/edit`, photoEditStateSchema);
}

/** Makes a new photo. It counts once it is saved with the message. */
export async function developPhoto(mediaId: string, edit: PhotoEdit): Promise<ApiResult<Media>> {
  return callAsUser(`/media/${part(mediaId)}/edits`, mediaSchema, { method: 'POST', body: edit });
}

/** Saves a new or an existing message. The button that was used says whether the family gets it. */
export async function saveMessage(
  familyId: string,
  existing: Pick<Message, 'id' | 'updatedAt' | 'status'> | undefined,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = readForm(form);
  const check = createMessageRequestSchema.safeParse({
    body: values.body,
    messageType: values.messageType,
    mediaIds: form.getAll('mediaIds'),
  });
  if (!check.success) {
    const empty = !values.body?.trim() && !form.has('mediaIds');
    return { errors: {}, problem: empty ? emptyMessage : messageProblems[400], values };
  }
  const { body, messageType, mediaIds } = check.data;
  const saved = existing
    ? await callAsUser(`/messages/${part(existing.id)}`, messageSchema, {
        method: 'PATCH',
        body: { body, messageType, mediaIds, updatedAt: existing.updatedAt },
      })
    : await callAsUser(`/families/${part(familyId)}/messages`, messageSchema, {
        method: 'POST',
        body: { body, messageType, mediaIds },
      });
  if (!saved.ok) {
    return { errors: {}, values, ...refused(saved, values, messageProblems) };
  }
  const { id } = saved.data;
  if (existing && existing.status !== 'draft') redirect(`${line(familyId)}/${id}`);
  if (values.doen !== 'ophangen') redirect(`${line(familyId)}#wasmand`);

  const submitted = await callAsUser(`/messages/${part(id)}/submit`, messageSchema, {
    method: 'POST',
  });
  // The draft is safe by now, so go on from there instead of making a second one.
  redirect(submitted.ok ? line(familyId) : `${line(familyId)}/${part(id)}/aanpassen?mislukt=1`);
}

export async function takeDown(
  familyId: string,
  messageId: string,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(`/messages/${part(messageId)}/archive`, messageSchema, {
    method: 'POST',
  });
  return refused(result, {}, messageProblems) ?? redirect(line(familyId));
}

export async function hangBack(
  familyId: string,
  messageId: string,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(`/messages/${part(messageId)}/restore`, messageSchema, {
    method: 'POST',
  });
  return refused(result, {}, messageProblems) ?? redirect(`${line(familyId)}/${part(messageId)}`);
}

export async function deleteMessage(
  familyId: string,
  messageId: string,
  _previous: FormState,
): Promise<FormState> {
  const result = await callAsUser(`/messages/${part(messageId)}`, z.undefined(), {
    method: 'DELETE',
  });
  return refused(result, {}, messageProblems) ?? redirect(line(familyId));
}
