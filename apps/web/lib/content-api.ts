import {
  type ContentLimits,
  contentLimitsSchema,
  type Message,
  type MessagePage,
  messagePageSchema,
  messageSchema,
  type MessageStatus,
} from '@fgos/contracts';
import { notFound } from 'next/navigation';
import { load } from './family-api';

const part = encodeURIComponent;

export const loadLimits = (familyId: string): Promise<ContentLimits> =>
  load(`/families/${part(familyId)}/content-limits`, contentLimitsSchema);

export function loadMessages(
  familyId: string,
  { status, limit, cursor }: { status: MessageStatus; limit: number; cursor?: string | undefined },
): Promise<MessagePage> {
  const query = new URLSearchParams({ status, limit: String(limit), ...(cursor && { cursor }) });
  return load(`/families/${part(familyId)}/messages?${query}`, messagePageSchema);
}

export async function loadMessage(familyId: string, messageId: string): Promise<Message> {
  const message = await load(`/messages/${part(messageId)}`, messageSchema);
  if (message.familyId !== familyId) notFound();
  return message;
}
