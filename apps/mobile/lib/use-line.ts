import {
  describeProblem,
  type Family,
  familySchema,
  type Message,
  messagePageSchema,
} from '@fgos/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useSession } from './session';

const PAGE = 10;

interface Line {
  family: Family;
  messages: Message[];
  nextCursor: string | null;
  drafts: Message[];
}

/** What hangs on the line, or was taken down. Every visit loads again what was already shown. */
export function useLine(familyId: string, status: 'submitted' | 'archived') {
  const { client } = useSession();
  const [line, setLine] = useState<Line>();
  const [problem, setProblem] = useState<string>();
  const [loadingMore, setLoadingMore] = useState(false);
  const shown = useRef(0);
  /** An answer to an earlier question must not replace a newer one. */
  const turn = useRef(0);
  const path = `/families/${encodeURIComponent(familyId)}`;

  const load = useCallback(async () => {
    const mine = ++turn.current;
    const limit = Math.min(100, Math.max(PAGE, shown.current));
    const read = (query: string) =>
      client.request(`${path}/messages?${query}`, { schema: messagePageSchema });
    const [family, messages, drafts] = await Promise.all([
      client.request(path, { schema: familySchema }),
      read(`status=${status}&limit=${limit}`),
      read('status=draft&limit=20'),
    ]);
    if (mine !== turn.current) return;
    for (const result of [family, messages, drafts]) {
      if (result.ok) continue;
      // Access may have ended; only a lost connection leaves the messages on the screen.
      if (result.status !== undefined) setLine(undefined);
      return setProblem(describeProblem(result.status));
    }
    if (!family.ok || !messages.ok || !drafts.ok) return;
    shown.current = messages.data.items.length;
    setProblem(undefined);
    setLine({
      family: family.data,
      messages: messages.data.items,
      nextCursor: messages.data.nextCursor,
      drafts: status === 'submitted' ? drafts.data.items : [],
    });
  }, [client, path, status]);

  const more = async () => {
    if (!line?.nextCursor || loadingMore) return;
    const mine = turn.current;
    setLoadingMore(true);
    const result = await client.request(
      `${path}/messages?status=${status}&limit=${PAGE}&cursor=${line.nextCursor}`,
      { schema: messagePageSchema },
    );
    setLoadingMore(false);
    if (mine !== turn.current) return;
    if (!result.ok) return setProblem(describeProblem(result.status));
    const messages = [...line.messages, ...result.data.items];
    shown.current = messages.length;
    setProblem(undefined);
    setLine({ ...line, messages, nextCursor: result.data.nextCursor });
  };

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return { line, problem, load, more, loadingMore };
}
