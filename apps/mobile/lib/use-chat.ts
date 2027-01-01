import {
  chatChangesSchema,
  ChatFeed,
  chatHistorySchema,
  chatMessageSchema,
  chatRoomPageSchema,
  chatRoomSchema,
  type ContentLimits,
  contentLimitsSchema,
  describeProblem,
  type Family,
  familyMemberPageSchema,
  familySchema,
  firstChatPage,
  userSchema,
} from '@fgos/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { ApiClient, ApiResult } from './api-client';
import { useSession } from './session';

export interface OpenChat {
  feed: ChatFeed;
  family: Family;
  userId: string;
  members: number;
  limits: ContentLimits;
}

async function open(client: ApiClient, familyId: string): Promise<ApiResult<OpenChat>> {
  const path = `/families/${encodeURIComponent(familyId)}`;
  const [family, user, members, limits, rooms] = await Promise.all([
    client.request(path, { schema: familySchema }),
    client.request('/me', { schema: userSchema }),
    client.request(`${path}/members?limit=100`, { schema: familyMemberPageSchema }),
    client.request(`${path}/content-limits`, { schema: contentLimitsSchema }),
    client.request(`${path}/chat/rooms`, { schema: chatRoomPageSchema }),
  ]);
  if (!family.ok) return family;
  if (!user.ok) return user;
  if (!members.ok) return members;
  if (!limits.ok) return limits;
  if (!rooms.ok) return rooms;
  const room = rooms.data.items[0];
  if (!room) return { ok: false, status: 404 };

  const chat = `/chat/rooms/${room.id}`;
  const history = await client.request(`${chat}/messages?limit=${firstChatPage(room)}`, {
    schema: chatHistorySchema,
  });
  if (!history.ok) return history;
  const feed = new ChatFeed(
    user.data.id,
    { room, history: history.data },
    {
      older: (cursor) =>
        client.request(`${chat}/messages?cursor=${cursor}`, { schema: chatHistorySchema }),
      changes: (after) =>
        client.request(`${chat}/changes?after=${after}&limit=100`, { schema: chatChangesSchema }),
      send: (body) =>
        client.request(`${chat}/messages`, { method: 'POST', body, schema: chatMessageSchema }),
      markRead: (sequence) =>
        client.request(`${chat}/read`, {
          method: 'PUT',
          body: { sequence },
          schema: chatRoomSchema,
        }),
    },
  );
  return {
    ok: true,
    data: {
      feed,
      family: family.data,
      userId: user.data.id,
      members: members.data.items.length,
      limits: limits.data,
    },
  };
}

/** Opens the chat once, and follows it while this screen is the one someone looks at. */
export function useChat(familyId: string) {
  const { client } = useSession();
  const [chat, setChat] = useState<OpenChat>();
  const [problem, setProblem] = useState<string>();
  const opening = useRef(false);

  const load = useCallback(async () => {
    if (opening.current) return;
    opening.current = true;
    const result = await open(client, familyId);
    opening.current = false;
    if (result.ok) setChat(result.data);
    setProblem(result.ok ? undefined : describeProblem(result.status));
  }, [client, familyId]);

  useFocusEffect(
    useCallback(() => {
      if (!chat) {
        void load();
        return;
      }
      let stop: (() => void) | undefined;
      const follow = (state: string | null | undefined) => {
        stop?.();
        stop = state === 'active' ? chat.feed.watch() : undefined;
      };
      follow(AppState.currentState);
      const listener = AppState.addEventListener('change', follow);
      return () => {
        listener.remove();
        stop?.();
      };
    }, [chat, load]),
  );
  return { chat, problem, load };
}
