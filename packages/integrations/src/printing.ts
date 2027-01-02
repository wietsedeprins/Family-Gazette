import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  type PrintProviderCode,
  printPackageKey,
  type PrintStep,
  type PublicationType,
  readPrintReference,
} from '@fgos/domain';
import { strToU8, zipSync } from 'fflate';
import { z } from 'zod';
import type { ObjectStorage } from './storage.js';

export interface PostalAddress {
  name: string;
  line1: string;
  line2: string;
  postalCode: string;
  city: string;
  region: string;
  countryCode: string;
}

/** One order as a printer gets it. */
export interface PrintSubmission {
  /** Names this hand-over. Submitting the same one again gives no second parcel. */
  reference: string;
  orderNumber: number;
  copies: number;
  publicationType: PublicationType;
  pageCount: number;
  address: PostalAddress;
  document: { storageKey: string; checksumSha256: string; file: Uint8Array };
}

export interface PrintReceipt {
  providerOrderId: string;
  /** Files for the people who print, when those are our own. */
  packageKey?: string;
}

/** An order that a printer has. */
export interface SubmittedPrint {
  reference: string;
  providerOrderId: string | null;
  submittedAt: Date;
}

export interface PrintNews {
  status: PrintStep | 'failed';
  tracking?: { carrier?: string | undefined; code?: string | undefined; url?: string | undefined };
}

/** Something a printer sent by itself. */
export interface PrintEvent extends PrintNews {
  eventId: string;
  reference: string;
}

export interface PrintProvider {
  readonly code: PrintProviderCode;
  /** How long to wait before asking again how far an order is. Null when people tell. */
  readonly checkEveryMs: number | null;
  /** Safe to repeat. Rejects with `PrintRejected` when asking again makes no sense. */
  submit(order: PrintSubmission): Promise<PrintReceipt>;
  getStatus(order: SubmittedPrint): Promise<PrintNews>;
  /** Rejects when it is too late. An order that it never got is fine. */
  cancel(order: Pick<SubmittedPrint, 'reference' | 'providerOrderId'>): Promise<void>;
  /** Undefined when the message does not prove that it is from this printer, and is recent. */
  readEvent?(body: Uint8Array, signature: string, now?: Date): PrintEvent | undefined;
}

/** The printer read the order and refuses it. */
export class PrintRejected extends Error {
  override name = 'PrintRejected';
}

const MINUTE = 60_000;

/** Prints nothing. An order reaches its door in four minutes, one step a minute. */
export class MockPrintProvider implements PrintProvider {
  readonly code = 'mock';
  readonly checkEveryMs = MINUTE;

  constructor(private readonly now = () => Date.now()) {}

  async submit({ reference }: PrintSubmission): Promise<PrintReceipt> {
    return { providerOrderId: `mock-${reference}` };
  }

  async getStatus({ reference, submittedAt }: SubmittedPrint): Promise<PrintNews> {
    const steps: PrintStep[] = ['submitted', 'printing', 'printed', 'shipped', 'delivered'];
    const minutes = Math.floor((this.now() - submittedAt.getTime()) / MINUTE);
    const status = steps[Math.min(Math.max(minutes, 0), steps.length - 1)] ?? 'submitted';
    return minutes < 3
      ? { status }
      : { status, tracking: { carrier: 'Proefpost', code: `PROEF-${reference.slice(0, 8)}` } };
  }

  async cancel(): Promise<void> {}
}

/** Our own people print: they get the files in one package and report on the board. */
export class InHousePrintProvider implements PrintProvider {
  readonly code = 'in_house';
  readonly checkEveryMs = null;

  constructor(private readonly storage: Pick<ObjectStorage, 'write'>) {}

  async submit(order: PrintSubmission): Promise<PrintReceipt> {
    const { reference, orderNumber, document } = order;
    const folder = `krant-${orderNumber}`;
    const files = {
      // A PDF is compressed already.
      [`${folder}/krant.pdf`]: [document.file, { level: 0 }] as [Uint8Array, { level: 0 }],
      [`${folder}/adres.txt`]: strToU8(addressSheet(order)),
    };
    const orderId = readPrintReference(reference)?.orderId ?? reference;
    const packageKey = printPackageKey(orderId, randomUUID(), orderNumber);
    await this.storage.write(packageKey, zipSync(files), 'application/zip');
    return { providerOrderId: reference, packageKey };
  }

  async getStatus(): Promise<PrintNews> {
    return { status: 'submitted' };
  }

  async cancel(): Promise<void> {}
}

const publicationNames: Record<PublicationType, string> = {
  gazette: 'Krant',
  special: 'Extra krant',
  yearbook: 'Jaarboek',
};

function addressSheet({ orderNumber, copies, address, ...order }: PrintSubmission): string {
  const { name, line1, line2, postalCode, city, region, countryCode } = address;
  return [
    `Bestelling ${orderNumber}`,
    `${publicationNames[order.publicationType]}, ${order.pageCount} bladzijden`,
    `Aantal: ${copies}`,
    '',
    'Aan:',
    name,
    line1,
    line2,
    `${postalCode} ${city}`,
    region,
    countryCode,
  ]
    .filter((line, index) => line !== '' || index === 3)
    .join('\r\n')
    .concat('\r\n');
}

const HOUR = 60 * MINUTE;
const TIMEOUT_MS = 15_000;
/** An older message may have been caught and sent again. */
const TOLERANCE_MS = 5 * MINUTE;

const trackingSchema = z.object({
  carrier: z.string().min(1).max(60).optional(),
  code: z.string().min(1).max(100).optional(),
  url: z
    .url({ protocol: /^https$/ })
    .max(500)
    .optional(),
});
const newsSchema = z.object({
  status: z.enum(['submitted', 'printing', 'printed', 'shipped', 'delivered', 'failed']),
  tracking: trackingSchema.optional(),
});
const receiptSchema = z.object({ id: z.string().min(1).max(200) });
const eventSchema = newsSchema.extend({
  id: z.string().min(1).max(200),
  reference: z.string().min(1).max(100),
});

const toNews = ({ status, tracking }: z.infer<typeof newsSchema>): PrintNews => ({
  status,
  ...(tracking && { tracking }),
});

export interface ExternalPrintOptions {
  url: string;
  apiKey: string;
  webhookSecret: string;
}

/** What the printer puts in `x-print-signature`. */
export function signPrintEvent(body: Uint8Array, secret: string, at = new Date()): string {
  const time = Math.floor(at.getTime() / 1_000);
  return `t=${time},v1=${createHmac('sha256', secret).update(`${time}.`).update(body).digest('hex')}`;
}

/**
 * A printing house outside, through an agreement of our own: no partner is chosen yet. A real one
 * that speaks another language gets a class next to this one.
 */
export class ExternalPrintProvider implements PrintProvider {
  readonly code = 'external';
  readonly checkEveryMs = HOUR / 4;

  constructor(
    private readonly options: ExternalPrintOptions,
    private readonly storage: Pick<ObjectStorage, 'signDownload'>,
  ) {}

  async submit(order: PrintSubmission): Promise<PrintReceipt> {
    const { reference, copies, publicationType, pageCount, address, document } = order;
    const answer = await this.ask('POST', '/orders', reference, {
      reference,
      product: publicationType,
      copies,
      pageCount,
      shippingAddress: address,
      // The address works for at least ten minutes, so the printer fetches the file at once.
      document: {
        url: await this.storage.signDownload(document.storageKey),
        sha256: document.checksumSha256,
      },
    });
    return { providerOrderId: receiptSchema.parse(answer).id };
  }

  async getStatus({ reference }: SubmittedPrint): Promise<PrintNews> {
    return toNews(newsSchema.parse(await this.ask('GET', `/orders/${reference}`)));
  }

  async cancel({ reference }: { reference: string }): Promise<void> {
    await this.ask('POST', `/orders/${reference}/cancel`, `${reference}-cancel`);
  }

  readEvent(body: Uint8Array, signature: string, now = new Date()): PrintEvent | undefined {
    const time = Number(/^t=(\d{1,12}),v1=[\da-f]{64}$/.exec(signature)?.[1] ?? NaN) * 1_000;
    if (!(Math.abs(now.getTime() - time) <= TOLERANCE_MS)) return undefined;
    const expected = signPrintEvent(body, this.options.webhookSecret, new Date(time));
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return undefined;
    let content: unknown;
    try {
      content = JSON.parse(Buffer.from(body).toString('utf8'));
    } catch {
      return undefined;
    }
    const event = eventSchema.safeParse(content);
    if (!event.success) return undefined;
    const { id: eventId, reference } = event.data;
    return { eventId, reference, ...toNews(event.data) };
  }

  /** Errors say what went wrong and never what was sent, because that holds an address. */
  private async ask(
    method: 'GET' | 'POST',
    path: string,
    idempotencyKey?: string,
    body?: object,
  ): Promise<unknown> {
    const response = await fetch(`${this.options.url.replace(/\/$/, '')}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.options.apiKey}`,
        ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      // A redirect would take the key and the address to somewhere we did not configure.
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (path.endsWith('/cancel') && response.status === 404) return undefined;
    if ([400, 409, 422].includes(response.status)) {
      throw new PrintRejected(`The printer refused with ${response.status}.`);
    }
    if (!response.ok) throw new Error(`The printer answered ${response.status}.`);
    return response.status === 204 ? undefined : response.json();
  }
}

export type PrintProviders = ReadonlyMap<PrintProviderCode, PrintProvider>;

/** Every printer that can take an order here. `PRINT_PROVIDER` says who gets a new one. */
export function createPrintProviders(
  env: {
    NODE_ENV: string;
    PRINT_API_URL?: string | undefined;
    PRINT_API_KEY?: string | undefined;
    PRINT_WEBHOOK_SECRET?: string | undefined;
  },
  storage: ObjectStorage,
): PrintProviders {
  const providers: PrintProvider[] = [new InHousePrintProvider(storage)];
  if (env.NODE_ENV !== 'production') providers.push(new MockPrintProvider());
  const { PRINT_API_URL: url, PRINT_API_KEY: apiKey, PRINT_WEBHOOK_SECRET: webhookSecret } = env;
  if (url && apiKey && webhookSecret) {
    providers.push(new ExternalPrintProvider({ url, apiKey, webhookSecret }, storage));
  }
  return new Map(providers.map((provider) => [provider.code, provider]));
}
