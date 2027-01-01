import {
  type BlockedChatMember,
  blockedChatMemberPageSchema,
  type ChatHistory,
  chatHistorySchema,
  type ChatReportPage,
  chatReportPageSchema,
  type ChatRoom,
  chatRoomPageSchema,
} from '@fgos/contracts';
import { notFound } from 'next/navigation';
import { load } from './family-api';

const part = encodeURIComponent;

/** A family has one room. */
export async function loadRoom(familyId: string): Promise<ChatRoom> {
  const { items } = await load(`/families/${part(familyId)}/chat/rooms`, chatRoomPageSchema);
  return items[0] ?? notFound();
}

export const loadChat = (roomId: string, limit: number): Promise<ChatHistory> =>
  load(`/chat/rooms/${part(roomId)}/messages?limit=${limit}`, chatHistorySchema);

export const loadOpenReports = (familyId: string): Promise<ChatReportPage> =>
  load(`/families/${part(familyId)}/chat/reports?limit=100`, chatReportPageSchema);

export async function loadBlocked(familyId: string): Promise<BlockedChatMember[]> {
  const path = `/families/${part(familyId)}/chat/blocked-members?limit=100`;
  return (await load(path, blockedChatMemberPageSchema)).items;
}
