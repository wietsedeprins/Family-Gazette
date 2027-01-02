import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export interface PushMessage {
  /** The address of one phone. */
  to: string;
  title: string;
  body: string;
  /** Tells the app which page to open. */
  data: Record<string, string>;
}

/**
 * What the push service said at once. With `accepted` the phone may still turn out to be gone, which
 * the receipt tells later. Only `retry` is worth another attempt.
 */
export type PushTicket =
  { status: 'accepted'; id: string } | { status: 'gone' | 'retry' | 'refused' };

export type PushReceipt = 'delivered' | 'gone' | 'refused';

export interface PushProvider {
  /** One ticket per message, in the same order. Does not reject when the service is away. */
  send(messages: readonly PushMessage[]): Promise<PushTicket[]>;
  /** What became of earlier messages. One that the service does not know yet is left out. */
  receipts(ids: readonly string[]): Promise<ReadonlyMap<string, PushReceipt>>;
}

/** Keeps notifications in memory: the default, because a real one needs an app in the stores. */
export class MockPushProvider implements PushProvider {
  readonly sent: PushMessage[] = [];
  /** Phones that took the app away. */
  readonly gone = new Set<string>();
  private readonly tickets = new Map<string, string>();

  async send(messages: readonly PushMessage[]): Promise<PushTicket[]> {
    return messages.map((message) => {
      this.sent.push(message);
      const id = randomUUID();
      this.tickets.set(id, message.to);
      return { status: 'accepted', id };
    });
  }

  async receipts(ids: readonly string[]): Promise<ReadonlyMap<string, PushReceipt>> {
    return new Map(
      ids.flatMap((id) => {
        const to = this.tickets.get(id);
        this.tickets.delete(id);
        return to ? [[id, this.gone.has(to) ? 'gone' : 'delivered'] as const] : [];
      }),
    );
  }
}

const TIMEOUT_MS = 10_000;
/** The most that Expo takes in one request. */
const SEND_BATCH = 100;
const RECEIPT_BATCH = 300;

const resultSchema = z.union([
  z.object({ status: z.literal('ok'), id: z.string().min(1).max(100).optional() }),
  z.object({
    status: z.literal('error'),
    details: z.object({ error: z.string().optional() }).nullish(),
  }),
]);
type Result = z.infer<typeof resultSchema>;
const sendSchema = z.object({ data: z.array(resultSchema) });
const receiptsSchema = z.object({ data: z.record(z.string(), resultSchema) });

const reasonOf = (result: Result) =>
  result.status === 'error' ? result.details?.error : undefined;

function toTicket(result: Result): PushTicket {
  if (result.status === 'ok') {
    return result.id ? { status: 'accepted', id: result.id } : { status: 'refused' };
  }
  const reason = reasonOf(result);
  if (reason === 'DeviceNotRegistered') return { status: 'gone' };
  return { status: reason === 'MessageRateExceeded' ? 'retry' : 'refused' };
}

const batches = <T>(all: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) =>
    all.slice(at * size, (at + 1) * size),
  );

/** The push service of Expo, which passes everything on to Apple and Google. */
export class ExpoPushProvider implements PushProvider {
  constructor(private readonly options: { accessToken?: string | undefined; url?: string } = {}) {}

  async send(messages: readonly PushMessage[]): Promise<PushTicket[]> {
    const tickets: PushTicket[] = [];
    for (const batch of batches(messages, SEND_BATCH)) {
      const answer = await this.ask(
        '/send',
        batch.map((message) => ({ ...message, sound: 'default', channelId: 'default' })),
      ).then(
        (body) => sendSchema.safeParse(body).data?.data,
        () => undefined,
      );
      tickets.push(
        ...batch.map((_message, at): PushTicket => {
          const result = answer?.length === batch.length ? answer[at] : undefined;
          return result ? toTicket(result) : { status: 'retry' };
        }),
      );
    }
    return tickets;
  }

  async receipts(ids: readonly string[]): Promise<ReadonlyMap<string, PushReceipt>> {
    const found = new Map<string, PushReceipt>();
    for (const batch of batches(ids, RECEIPT_BATCH)) {
      const { data } = receiptsSchema.parse(await this.ask('/getReceipts', { ids: batch }));
      for (const [id, result] of Object.entries(data)) {
        const gone = reasonOf(result) === 'DeviceNotRegistered';
        found.set(id, result.status === 'ok' ? 'delivered' : gone ? 'gone' : 'refused');
      }
    }
    return found;
  }

  /** Errors name the answer and never what was sent, because that holds names and addresses. */
  private async ask(path: string, body: unknown): Promise<unknown> {
    const { accessToken, url = 'https://exp.host/--/api/v2/push' } = this.options;
    const response = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(accessToken && { authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify(body),
      // A redirect would take the token and the names to somewhere we did not configure.
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The push service answered ${response.status}.`);
    return response.json();
  }
}

/** Nothing when notifications from the server are off. */
export const createPushProvider = (env: {
  PUSH_PROVIDER: 'mock' | 'expo' | 'none';
  EXPO_ACCESS_TOKEN?: string | undefined;
}): PushProvider | undefined =>
  env.PUSH_PROVIDER === 'none'
    ? undefined
    : env.PUSH_PROVIDER === 'mock'
      ? new MockPushProvider()
      : new ExpoPushProvider({ accessToken: env.EXPO_ACCESS_TOKEN });
