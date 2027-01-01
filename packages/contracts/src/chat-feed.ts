import {
  type ChatChanges,
  type ChatHistory,
  type ChatMessage,
  type ChatRoom,
  maxUnreadCount,
  type SendChatMessageRequest,
} from './chat.js';

type Answer<T> = { ok: true; data: T } | { ok: false; status: number | undefined };

/** How the website and the app each reach the API. */
export interface ChatSource {
  older(cursor: string): Promise<Answer<ChatHistory>>;
  changes(after: number): Promise<Answer<ChatChanges>>;
  send(message: SendChatMessageRequest): Promise<Answer<ChatMessage>>;
  markRead(sequence: number): Promise<Answer<ChatRoom>>;
}

export interface ChatState {
  room: ChatRoom;
  /** Oldest first. */
  messages: readonly ChatMessage[];
  /** Set while there are older messages to load. */
  older: string | null;
  /** From here on, what others said is new to this person. */
  newFrom: number | undefined;
  offline: boolean;
  /** The person no longer belongs to the chat. Nothing of it stays. */
  ended: boolean;
}

const SOON = 3_000;
const LATE = 15_000;

/** How much to load at first, so that everything unread is there. */
export const firstChatPage = ({ unreadCount }: ChatRoom): number =>
  Math.min(100, Math.max(25, unreadCount + 5));

/** A random (version 4) UUID. `crypto` is missing on phones and on pages without HTTPS. */
function newId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (sign) => {
    const random = Math.floor(Math.random() * 16);
    return (sign === 'x' ? random : (random & 3) | 8).toString(16);
  });
}

/**
 * The chat as one person sees it. Asks for changes as long as someone watches, and less often when
 * it is quiet. A WebSocket can later call `look` instead.
 */
export class ChatFeed {
  private state: ChatState;
  /** Everything up to here was received. */
  private revision: number;
  private lastRead = 0;
  private looking: Promise<boolean> | undefined;
  private loadingOlder = false;
  private attempt: { content: string; id: string } | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private watching = false;
  private pause = SOON;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly userId: string,
    { room, history }: { room: ChatRoom; history: ChatHistory },
    private readonly source: ChatSource,
  ) {
    const messages = [...history.items].reverse();
    const byOthers = messages.filter((message) => this.isFromOther(message));
    const unread = room.unreadCount > 0 ? byOthers.slice(-room.unreadCount) : [];
    this.revision = history.revision;
    this.state = {
      room,
      messages,
      older: history.nextCursor,
      newFrom: unread[0]?.sequence,
      offline: false,
      ended: false,
    };
  }

  readonly getState = (): ChatState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  isNew(message: ChatMessage): boolean {
    const { newFrom } = this.state;
    return newFrom !== undefined && message.sequence >= newFrom && this.isFromOther(message);
  }

  countNew(): number {
    return Math.min(
      maxUnreadCount,
      this.state.messages.filter((message) => this.isNew(message)).length,
    );
  }

  /** Looks now and keeps looking, until the returned function is called. */
  watch(): () => void {
    this.watching = true;
    this.pause = SOON;
    void this.look();
    return () => {
      this.watching = false;
      clearTimeout(this.timer);
    };
  }

  /** Fetches what changed. Two calls at the same time share one look. */
  async look(): Promise<void> {
    clearTimeout(this.timer);
    this.looking ??= this.catchUp().finally(() => {
      this.looking = undefined;
    });
    const found = await this.looking;
    this.pause = found ? SOON : Math.min(LATE, this.pause * 1.25);
    clearTimeout(this.timer);
    if (this.watching && !this.state.ended) {
      this.timer = setTimeout(() => void this.look(), this.pause);
    }
  }

  async loadOlder(): Promise<void> {
    const { older } = this.state;
    if (!older || this.loadingOlder) return;
    this.loadingOlder = true;
    const result = await this.source.older(older);
    this.loadingOlder = false;
    if (!result.ok) return this.refused(result.status);
    // First the place to go on from, or the merge would leave these out as too old.
    this.change({ older: null });
    this.merge(result.data.items);
    this.change({ older: result.data.nextCursor, offline: false });
  }

  /** Answers with the status when it was refused. Trying the same words again never doubles them. */
  async send(body: string, attachmentMediaId?: string): Promise<Answer<ChatMessage>> {
    const content = JSON.stringify([body, attachmentMediaId]);
    if (this.attempt?.content !== content) this.attempt = { content, id: newId() };
    const result = await this.source.send({
      body,
      ...(attachmentMediaId && { attachmentMediaId }),
      clientMessageId: this.attempt.id,
    });
    if (result.ok) {
      this.attempt = undefined;
      this.change({ newFrom: undefined });
      this.merge([result.data]);
      void this.look();
    } else if (result.status === 403) {
      // The role changed, or an admin stepped in. The room says which.
      await this.askRoom(this.lastRead);
    }
    return result;
  }

  /** Shows a message that was just changed, without waiting for the next look. */
  keep(message: ChatMessage): void {
    this.merge([message]);
  }

  /** Call this when the newest message is on the screen. */
  async read(): Promise<void> {
    const newest = this.state.messages.at(-1)?.sequence ?? 0;
    if (newest <= this.lastRead) return;
    const before = this.lastRead;
    this.lastRead = newest;
    if (!(await this.askRoom(newest))) this.lastRead = before;
  }

  private async askRoom(sequence: number): Promise<boolean> {
    const result = await this.source.markRead(sequence);
    if (result.ok) this.change({ room: result.data });
    return result.ok;
  }

  private async catchUp(): Promise<boolean> {
    let found = false;
    for (;;) {
      const result = await this.source.changes(this.revision);
      if (!result.ok) {
        this.refused(result.status);
        return found;
      }
      const { items, revision, hasMore } = result.data;
      this.revision = revision;
      if (this.state.offline) this.change({ offline: false });
      if (items.length > 0) {
        found = true;
        this.noticeNew(items);
        this.merge(items);
      }
      if (!hasMore) return found;
    }
  }

  private noticeNew(items: readonly ChatMessage[]): void {
    if (this.state.newFrom !== undefined) return;
    const newest = this.state.messages.at(-1)?.sequence ?? 0;
    const arrived = items.filter((item) => item.sequence > newest && this.isFromOther(item));
    if (arrived.length > 0) {
      this.change({ newFrom: Math.min(...arrived.map(({ sequence }) => sequence)) });
    }
  }

  private isFromOther({ authorId, deleted }: ChatMessage): boolean {
    return authorId !== this.userId && !deleted;
  }

  private merge(items: readonly ChatMessage[]): void {
    const { messages, older } = this.state;
    const oldest = older === null ? 0 : (messages[0]?.sequence ?? 0);
    const byId = new Map(messages.map((message) => [message.id, message]));
    for (const item of items) {
      // Older than what is loaded: it comes along, as it is by then, with its own page.
      if (item.sequence < oldest) continue;
      if ((byId.get(item.id)?.revision ?? -1) < item.revision) byId.set(item.id, item);
    }
    this.change({ messages: [...byId.values()].sort((a, b) => a.sequence - b.sequence) });
  }

  private refused(status: number | undefined): void {
    if (status === 401 || status === 403 || status === 404) {
      this.change({ ended: true, messages: [], older: null, newFrom: undefined });
    } else {
      this.change({ offline: true });
    }
  }

  private change(changes: Partial<ChatState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}
