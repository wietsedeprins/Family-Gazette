'use server';

import {
  type ChatMessage,
  chatMessageSchema,
  chatProblems,
  type ChatReport,
  type ChatReportReceipt,
  chatReportReceiptSchema,
  chatReportSchema,
  type ChatRoom,
  chatRoomSchema,
  type EditChatMessageRequest,
  type ReportChatMessageRequest,
  type SendChatMessageRequest,
} from '@fgos/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ApiResult } from './api';
import { callAsUser } from './family-api';
import { type FormState, refused } from './form-state';

// As in the family actions, the ids come back from the browser and the API checks every call.
const part = encodeURIComponent;
const nothing = z.undefined();

export async function sendChat(
  roomId: string,
  body: SendChatMessageRequest,
): Promise<ApiResult<ChatMessage>> {
  const path = `/chat/rooms/${part(roomId)}/messages`;
  return callAsUser(path, chatMessageSchema, { method: 'POST', body });
}

export async function readChat(roomId: string, sequence: number): Promise<ApiResult<ChatRoom>> {
  const path = `/chat/rooms/${part(roomId)}/read`;
  return callAsUser(path, chatRoomSchema, { method: 'PUT', body: { sequence } });
}

export async function editChat(
  messageId: string,
  body: EditChatMessageRequest,
): Promise<ApiResult<ChatMessage>> {
  const path = `/chat/messages/${part(messageId)}`;
  return callAsUser(path, chatMessageSchema, { method: 'PATCH', body });
}

export async function deleteChat(messageId: string): Promise<ApiResult<undefined>> {
  return callAsUser(`/chat/messages/${part(messageId)}`, nothing, { method: 'DELETE' });
}

export async function reportChat(
  messageId: string,
  body: ReportChatMessageRequest,
): Promise<ApiResult<ChatReportReceipt>> {
  const path = `/chat/messages/${part(messageId)}/reports`;
  return callAsUser(path, chatReportReceiptSchema, { method: 'POST', body });
}

const desk = (familyId: string) => `/families/${part(familyId)}/over-de-straat/meldingen`;

/** Settles a report. With `remove` the message itself goes first. */
export async function settleReport(
  familyId: string,
  { id, messageId }: Pick<ChatReport, 'id' | 'messageId'>,
  decision: 'dismiss' | 'remove' | 'done',
  _previous: FormState,
): Promise<FormState> {
  if (decision === 'remove') {
    const removed = await deleteChat(messageId);
    // Gone already is just as good.
    if (!removed.ok && removed.status !== 404) {
      return { errors: {}, values: {}, ...refused(removed, {}, chatProblems) };
    }
  }
  const result = await callAsUser(`/chat/reports/${part(id)}/resolve`, chatReportSchema, {
    method: 'POST',
    body: { outcome: decision === 'dismiss' ? 'dismissed' : 'handled' },
  });
  return refused(result, {}, chatProblems) ?? redirect(desk(familyId));
}

export async function setBlocked(
  familyId: string,
  memberId: string,
  blocked: boolean,
  _previous: FormState,
): Promise<FormState> {
  const path = `/families/${part(familyId)}/chat/blocked-members/${part(memberId)}`;
  const result = await callAsUser(path, nothing, { method: blocked ? 'PUT' : 'DELETE' });
  return refused(result, {}, chatProblems) ?? redirect(desk(familyId));
}
