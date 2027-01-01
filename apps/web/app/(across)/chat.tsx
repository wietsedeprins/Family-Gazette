'use client';

import {
  chatChangesSchema,
  chatDay,
  chatEnded,
  ChatFeed,
  type ChatHistory,
  chatHistorySchema,
  type ChatMessage,
  chatOffline,
  type ChatRoom,
  type ContentLimits,
  describeChatDay,
  describeSilence,
  describeUnread,
} from '@fgos/contracts';
import Link from 'next/link';
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ZodType } from 'zod';
import type { ApiResult } from '../../lib/api';
import { attempt } from '../../lib/attempt';
import { readChat, sendChat } from '../../lib/chat-actions';
import { Street } from './across';
import styles from './across.module.css';
import { Bubble } from './bubble';
import { ChatComposer } from './chat-composer';
import { ReportDialog } from './report-dialog';

async function read<T>(
  { familyId, id }: ChatRoom,
  query: Record<string, string>,
  schema: ZodType<T>,
): Promise<ApiResult<T>> {
  const response = await fetch(
    `/families/${familyId}/over-de-straat/${id}?${new URLSearchParams(query)}`,
    { redirect: 'manual', signal: AbortSignal.timeout(15_000) },
  );
  // The session ended, and this is the way to the login page.
  if (response.type === 'opaqueredirect') return { ok: false, status: 401 };
  if (!response.ok) {
    return { ok: false, status: response.status >= 500 ? undefined : response.status };
  }
  return { ok: true, data: schema.parse(await response.json()) };
}

// Runs before the page is painted, but only where there is a page.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;
// The page scrolls smoothly by itself, which would leave someone halfway.
const behavior = 'instant';
const toEnd = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior });

export function Chat(props: {
  userId: string;
  familyName: string;
  limits: ContentLimits;
  start: { room: ChatRoom; history: ChatHistory };
  children: ReactNode;
}) {
  const { userId, familyName, limits, start, children } = props;
  const [feed] = useState(
    () =>
      new ChatFeed(userId, start, {
        older: (cursor) => attempt(read(start.room, { cursor }, chatHistorySchema)),
        changes: (after) => attempt(read(start.room, { after: String(after) }, chatChangesSchema)),
        send: (message) => attempt(sendChat(start.room.id, message)),
        markRead: (sequence) => attempt(readChat(start.room.id, sequence)),
      }),
  );
  const state = useSyncExternalStore(feed.subscribe, feed.getState, feed.getState);
  const { messages, room, newFrom } = state;
  const [reporting, setReporting] = useState<ChatMessage>();
  const [atEnd, setAtEnd] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const firstNew = useRef<HTMLLIElement>(null);
  const shown = useRef({ first: messages[0]?.id, last: messages.at(-1)?.id, height: 0 });

  useEffect(() => {
    let stop: (() => void) | undefined;
    const follow = () => {
      stop?.();
      stop = document.hidden ? undefined : feed.watch();
    };
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      stop?.();
    };
  }, [feed]);

  useEffect(() => {
    if (!end.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      setAtEnd(entry?.isIntersecting ?? false),
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, []);

  const first = messages[0]?.id;
  const last = messages.at(-1);
  useEffect(() => {
    const look = () => {
      if (atEnd && !document.hidden) void feed.read();
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [feed, atEnd, last?.id]);

  // Someone starts at what is new to them, or at the end.
  useBeforePaint(() => {
    if (firstNew.current) firstNew.current.scrollIntoView({ block: 'center', behavior });
    else toEnd();
  }, []);

  // Older messages come in above without moving what is on the screen. New ones come into view
  // for whoever was at the end, or just spoke.
  useBeforePaint(() => {
    const height = document.documentElement.scrollHeight;
    const before = shown.current;
    if (before.height > 0) {
      if (first !== before.first) window.scrollBy({ top: height - before.height, behavior });
      else if (last?.id !== before.last && (atEnd || last?.authorId === userId)) toEnd();
    }
    shown.current = { first, last: last?.id, height };
  });

  const loadOlder = async () => {
    setLoadingOlder(true);
    await feed.loadOlder();
    setLoadingOlder(false);
  };
  const keep = useCallback((message: ChatMessage) => feed.keep(message), [feed]);
  const look = useCallback(() => void feed.look(), [feed]);

  const silence = describeSilence(room);
  const count = feed.countNew();
  return (
    <main className={styles.page}>
      <Street>
        {children}
        {state.older && (
          <button
            type="button"
            className={styles.pill}
            disabled={loadingOlder}
            onClick={() => void loadOlder()}
          >
            {loadingOlder ? 'Even kijken…' : 'Vroeger in het gesprek'}
          </button>
        )}
        <ol className={styles.talk} aria-label="Het gesprek">
          {messages.map((message, index) => {
            const before = messages[index - 1];
            return (
              <Fragment key={message.id}>
                {(!before || chatDay(before.createdAt) !== chatDay(message.createdAt)) && (
                  <li className={styles.day} suppressHydrationWarning>
                    {describeChatDay(message.createdAt)}
                  </li>
                )}
                {newFrom === message.sequence && count > 0 && (
                  <li ref={firstNew} className={styles.new}>
                    {describeUnread(count)}
                  </li>
                )}
                <Bubble
                  message={message}
                  mine={message.authorId === userId}
                  lit={feed.isNew(message)}
                  onChanged={keep}
                  onGone={look}
                  onReport={setReporting}
                />
              </Fragment>
            );
          })}
        </ol>
        {state.ended ? (
          <p role="alert" className={styles.quiet}>
            {chatEnded} <Link href="/families">Naar mijn brievenbussen</Link>
          </p>
        ) : (
          messages.length === 0 && (
            <p className={styles.quiet}>
              Het is nog stil in de straat.{' '}
              {room.canWrite && 'Doe het raam open en zeg als eerste iets.'}
            </p>
          )
        )}
        <div ref={end} className={styles.end} />
      </Street>
      <p role="status" className={styles.unseen}>
        {count > 0 && describeUnread(count)}
      </p>
      <div className={styles.cobbles}>
        {!atEnd && count > 0 && (
          <button type="button" className={styles.pill} onClick={toEnd}>
            Naar het nieuwste
          </button>
        )}
        {state.offline && (
          <p role="alert" className={styles.slab}>
            {chatOffline}
          </p>
        )}
        {silence && !state.ended && <p className={styles.slab}>{silence}</p>}
        {room.canWrite && !state.ended && <ChatComposer feed={feed} limits={limits} />}
      </div>
      {reporting && (
        <ReportDialog
          message={reporting}
          familyName={familyName}
          onClose={() => setReporting(undefined)}
        />
      )}
    </main>
  );
}
