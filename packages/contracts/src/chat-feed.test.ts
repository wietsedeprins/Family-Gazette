import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, ChatRoom } from './chat.js';
import { ChatFeed, type ChatSource, firstChatPage } from './chat-feed.js';

const message = (sequence: number, changes: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `message-${sequence}`,
  roomId: 'room',
  authorId: 'bram',
  authorName: 'Bram',
  sequence,
  revision: sequence,
  body: `Bericht ${sequence}`,
  attachment: null,
  createdAt: '2027-03-14T13:02:00.000Z',
  editedAt: null,
  deleted: false,
  canEdit: false,
  canDelete: false,
  canReport: true,
  ...changes,
});
const room: ChatRoom = {
  id: 'room',
  familyId: 'family',
  name: 'Familie',
  unreadCount: 0,
  revision: 3,
  canWrite: true,
  blocked: false,
};
const ok = <T>(data: T) => ({ ok: true as const, data });
const quiet = (revision: number) => ok({ items: [], revision, hasMore: false });
const mine = { authorId: 'lotte' };

/** Three messages are loaded; an older page is there when `older` is given. */
function open(unreadCount = 0, older: string | null = null) {
  const source = {
    older: vi.fn<ChatSource['older']>(),
    changes: vi.fn<ChatSource['changes']>().mockImplementation(async (after) => quiet(after)),
    send: vi.fn<ChatSource['send']>(),
    markRead: vi.fn<ChatSource['markRead']>().mockResolvedValue(ok(room)),
  };
  const items = [message(13), message(12, mine), message(11)];
  const history = { items, nextCursor: older, revision: 13 };
  const feed = new ChatFeed('lotte', { room: { ...room, unreadCount }, history }, source);
  const shown = () => feed.getState().messages.map(({ sequence }) => sequence);
  return { source, feed, shown };
}

describe('what is new', () => {
  it('starts at the first unread message of someone else', () => {
    const { feed } = open(2);
    expect(feed.getState().newFrom).toBe(11);
    expect(feed.getState().messages.map((item) => feed.isNew(item))).toEqual([true, false, true]);
    expect(feed.countNew()).toBe(2);
  });

  it('marks what arrives while watching, until the person answers', async () => {
    const { feed, source } = open();
    expect(feed.getState().newFrom).toBeUndefined();
    source.changes.mockResolvedValueOnce(
      ok({ items: [message(14, mine), message(15)], revision: 15, hasMore: false }),
    );
    await feed.look();
    expect(feed.getState().newFrom).toBe(15);
    source.send.mockResolvedValue(ok(message(16, mine)));
    await feed.send('Ja');
    expect(feed.getState().newFrom).toBeUndefined();
  });

  it('does not call an old message new because it was changed', async () => {
    const { feed, source } = open();
    const changed = message(11, { revision: 14, body: 'Anders' });
    source.changes.mockResolvedValueOnce(ok({ items: [changed], revision: 14, hasMore: false }));
    await feed.look();
    expect(feed.getState().newFrom).toBeUndefined();
    expect(feed.getState().messages[0]?.body).toBe('Anders');
  });
});

it('fetches until it has everything, and goes on from there', async () => {
  const { feed, source, shown } = open();
  source.changes
    .mockResolvedValueOnce(ok({ items: [message(14)], revision: 14, hasMore: true }))
    .mockResolvedValueOnce(ok({ items: [message(15)], revision: 15, hasMore: false }));
  await Promise.all([feed.look(), feed.look()]);
  await feed.look();
  expect(shown()).toEqual([11, 12, 13, 14, 15]);
  expect(source.changes.mock.calls).toEqual([[13], [14], [15]]);
});

it('leaves out a change to a message that is not loaded yet, and keeps the newest version', async () => {
  const { feed, source, shown } = open(0, '11');
  source.changes.mockResolvedValueOnce(
    ok({ items: [message(2, { revision: 14 })], revision: 14, hasMore: false }),
  );
  await feed.look();
  expect(shown()).toEqual([11, 12, 13]);
  feed.keep(message(13, { revision: 20, body: 'Nieuwer' }));
  feed.keep(message(13, { revision: 19, body: 'Ouder' }));
  expect(feed.getState().messages.at(-1)?.body).toBe('Nieuwer');
});

it('loads older messages, one page at a time', async () => {
  const { feed, source, shown } = open(0, '11');
  source.older.mockResolvedValue(
    ok({ items: [message(10), message(9)], nextCursor: '9', revision: 13 }),
  );
  await Promise.all([feed.loadOlder(), feed.loadOlder()]);
  expect(source.older.mock.calls).toEqual([['11']]);
  expect(shown()).toEqual([9, 10, 11, 12, 13]);
  expect(feed.getState().older).toBe('9');
});

describe('sending', () => {
  it('repeats the same words with the same id, and other words with another', async () => {
    const { feed, source } = open();
    source.send.mockResolvedValue({ ok: false, status: undefined });
    await feed.send('Hallo');
    await feed.send('Hallo');
    await feed.send('Hallo allemaal');
    const [first, second, third] = source.send.mock.calls.map(([sent]) => sent.clientMessageId);
    expect(first).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it('finds out that writing is over after a refusal', async () => {
    const { feed, source } = open();
    source.send.mockResolvedValue({ ok: false, status: 403 });
    source.markRead.mockResolvedValue(ok({ ...room, canWrite: false, blocked: true }));
    await feed.send('Hallo');
    expect(feed.getState().room.blocked).toBe(true);
  });
});

it('marks as read once, and again after that failed', async () => {
  const { feed, source } = open(1);
  source.markRead.mockResolvedValueOnce({ ok: false, status: undefined });
  await feed.read();
  await feed.read();
  await feed.read();
  expect(source.markRead.mock.calls).toEqual([[13], [13]]);
});

it('keeps the messages without a connection, and nothing without access', async () => {
  const { feed, source, shown } = open();
  source.changes.mockResolvedValueOnce({ ok: false, status: undefined });
  await feed.look();
  expect(feed.getState().offline).toBe(true);
  expect(shown()).toHaveLength(3);
  await feed.look();
  expect(feed.getState().offline).toBe(false);
  source.changes.mockResolvedValueOnce({ ok: false, status: 404 });
  await feed.look();
  expect(feed.getState()).toMatchObject({ ended: true, messages: [] });
});

describe('watching', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('looks less often when it is quiet, and not at all when nobody watches', async () => {
    const { feed, source } = open();
    const stop = feed.watch();
    await vi.advanceTimersByTimeAsync(60_000);
    const inFirstMinute = source.changes.mock.calls.length;
    expect(inFirstMinute).toBeGreaterThan(5);
    expect(inFirstMinute).toBeLessThan(15);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(source.changes).toHaveBeenCalledTimes(inFirstMinute);
  });
});

it('loads every unread message at first, within the limit of a page', () => {
  expect([0, 24, 100].map((unreadCount) => firstChatPage({ ...room, unreadCount }))).toEqual([
    25, 29, 100,
  ]);
});
