import { createHash, createHmac, randomUUID } from 'node:crypto';
import { type PaymentProviderCode, type PaymentStatus, writeGiftCode } from '@fgos/domain';
import { z } from 'zod';

export interface PaymentRequest {
  /** Our own id. Asking twice with the same one gives one payment. */
  reference: string;
  amountMinor: number;
  currency: string;
  /** What someone sees on the page and on the statement of the bank. */
  description: string;
}

export interface CheckoutRequest extends PaymentRequest {
  /** Where the page of the payment company sends people back to. */
  returnUrl: string;
  /** Who can be charged again later. Null for a payment that stays the only one. */
  customer: { id: string | null; name: string; email: string } | null;
}

export interface RefundRequest extends PaymentRequest {
  /** What was paid. `reference` is our own id of the refund. */
  providerPaymentId: string;
}

export interface Checkout {
  providerPaymentId: string;
  providerCustomerId: string | null;
  /** The page of the payment company. Card numbers are typed there and nowhere else. */
  checkoutUrl: string;
}

export interface PaymentNews {
  status: PaymentStatus;
  reference: string | null;
  amountMinor: number;
  currency: string;
  providerCustomerId: string | null;
}

export interface PaymentProvider {
  readonly code: PaymentProviderCode;
  createCheckout(request: CheckoutRequest): Promise<Checkout>;
  /** Without the person. Rejects with `PaymentRejected` when asking again makes no sense. */
  charge(
    request: PaymentRequest & { providerCustomerId: string },
  ): Promise<{ providerPaymentId: string }>;
  /**
   * Gives everything back to the account that it came from. Asking twice never gives it twice.
   * Rejects with `PaymentRejected` when a person has to do it.
   */
  refund(request: RefundRequest): Promise<void>;
  /** Undefined when the payment company does not know it. */
  getPayment(providerPaymentId: string): Promise<PaymentNews | undefined>;
  /**
   * The id in a message that says that something changed. Such a message proves nothing: the news
   * itself always comes from `getPayment`.
   */
  readWebhook(body: unknown): string | undefined;
}

/** The payment company read the request and refuses it, for instance without a valid mandate. */
export class PaymentRejected extends Error {
  override name = 'PaymentRejected';
}

/** The part of Redis that the mock keeps its payments in. */
export interface MockPaymentStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

const mockPaymentSchema = z.object({
  reference: z.string(),
  amountMinor: z.number(),
  currency: z.string(),
  description: z.string(),
  returnUrl: z.string().nullable(),
  providerCustomerId: z.string().nullable(),
  status: z.enum(['pending', 'paid', 'failed', 'cancelled', 'refunded']),
  createdAt: z.number(),
});
type MockPayment = z.infer<typeof mockPaymentSchema>;

/** `paid_once`: this time it works and the next times it does not, to see what happens then. */
export const mockOutcomes = ['paid', 'paid_once', 'failed', 'cancelled'] as const;
export type MockOutcome = (typeof mockOutcomes)[number];

const mockWebhookSchema = z.object({ id: z.string().regex(/^mock_[\w-]{1,80}$/) });

/** Takes no money. Its page is on our own website and asks what should happen. */
export class MockPaymentProvider implements PaymentProvider {
  readonly code = 'mock';

  constructor(
    private readonly store: MockPaymentStore,
    private readonly appUrl: string,
    private readonly now = () => Date.now(),
  ) {}

  async createCheckout({ customer, returnUrl, ...request }: CheckoutRequest): Promise<Checkout> {
    const id = `mock_${request.reference}`;
    const known = await this.find(id);
    const providerCustomerId =
      known?.providerCustomerId ?? (customer && (customer.id ?? `mock-customer-${randomUUID()}`));
    if (!known) await this.write(id, { ...request, returnUrl, providerCustomerId });
    const checkoutUrl = `${this.appUrl.replace(/\/$/, '')}/proefbetaling/${id}`;
    return { providerPaymentId: id, providerCustomerId, checkoutUrl };
  }

  async charge({
    providerCustomerId,
    ...request
  }: PaymentRequest & { providerCustomerId: string }): Promise<{ providerPaymentId: string }> {
    const id = `mock_${request.reference}`;
    const broken = (await this.store.get(`mock-customer:${providerCustomerId}`)) === 'broken';
    if (!(await this.find(id))) {
      const status = broken ? 'failed' : 'paid';
      await this.write(id, { ...request, returnUrl: null, providerCustomerId, status });
    }
    return { providerPaymentId: id };
  }

  async refund({ providerPaymentId: id, amountMinor }: RefundRequest): Promise<void> {
    const payment = await this.find(id);
    if (payment?.status === 'refunded') return;
    if (payment?.status !== 'paid' || payment.amountMinor !== amountMinor) {
      throw new PaymentRejected('There is nothing to give back.');
    }
    await this.store.set(`mock-payment:${id}`, JSON.stringify({ ...payment, status: 'refunded' }));
  }

  async getPayment(id: string): Promise<PaymentNews | undefined> {
    const payment = await this.find(id);
    if (!payment) return undefined;
    const { reference, amountMinor, currency, providerCustomerId, createdAt } = payment;
    // A page that somebody left open stops working, as a real one does.
    const old = payment.status === 'pending' && this.now() - createdAt > 60 * 60_000;
    const status = old ? 'cancelled' : payment.status;
    return { status, reference, amountMinor, currency, providerCustomerId };
  }

  readWebhook(body: unknown): string | undefined {
    return mockWebhookSchema.safeParse(body).data?.id;
  }

  /** What the page shows. */
  async describe(id: string): Promise<MockPayment | undefined> {
    return this.find(id);
  }

  /** Somebody pressed a button on the page. Only the first time counts. */
  async complete(id: string, outcome: MockOutcome): Promise<MockPayment | undefined> {
    const payment = await this.find(id);
    if (payment?.status !== 'pending') return payment;
    const { providerCustomerId } = payment;
    if (providerCustomerId) {
      const mood = outcome === 'paid_once' ? 'broken' : 'fine';
      await this.store.set(`mock-customer:${providerCustomerId}`, mood);
    }
    const changed = { ...payment, status: outcome === 'paid_once' ? ('paid' as const) : outcome };
    await this.store.set(`mock-payment:${id}`, JSON.stringify(changed));
    return changed;
  }

  private async find(id: string): Promise<MockPayment | undefined> {
    const text = await this.store.get(`mock-payment:${id}`);
    return text ? mockPaymentSchema.parse(JSON.parse(text)) : undefined;
  }

  private async write(
    id: string,
    payment: Omit<MockPayment, 'status' | 'createdAt'> & Partial<Pick<MockPayment, 'status'>>,
  ): Promise<void> {
    const row: MockPayment = { status: 'pending', createdAt: this.now(), ...payment };
    await this.store.set(`mock-payment:${id}`, JSON.stringify(row));
  }
}

const TIMEOUT_MS = 15_000;
const amountSchema = z.object({
  currency: z.string().length(3),
  value: z.string().regex(/^\d+\.\d{2}$/),
});
const molliePaymentSchema = z.object({
  id: z.string().regex(/^tr_\w+$/),
  status: z.enum(['open', 'pending', 'authorized', 'paid', 'canceled', 'expired', 'failed']),
  amount: amountSchema,
  amountRefunded: amountSchema.optional(),
  amountChargedBack: amountSchema.optional(),
  customerId: z.string().nullish(),
  metadata: z.unknown(),
  _links: z.object({ checkout: z.object({ href: z.url() }).nullish() }).optional(),
});
const mollieCustomerSchema = z.object({ id: z.string().regex(/^cst_\w+$/) });
const mollieMetadataSchema = z.object({ reference: z.string() });
const mollieWebhookSchema = z.object({ id: z.string().regex(/^tr_\w{1,60}$/) });

const mollieStatus = {
  open: 'pending',
  pending: 'pending',
  authorized: 'authorized',
  paid: 'paid',
  canceled: 'cancelled',
  expired: 'cancelled',
  failed: 'failed',
} as const satisfies Record<z.infer<typeof molliePaymentSchema>['status'], PaymentStatus>;

const toMinor = (amount?: z.infer<typeof amountSchema>): number =>
  amount ? Number(amount.value.replace('.', '')) : 0;
const toValue = (minor: number) =>
  `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;

export interface MollieOptions {
  apiKey: string;
  /** Left out when Mollie cannot reach it; the worker then asks by itself. */
  webhookUrl: string | undefined;
  baseUrl?: string;
}

/**
 * Mollie, through version 2 of its API. We keep the calendar of a subscription ourselves, so this
 * uses payments and customers, and not the subscriptions of Mollie.
 */
export class MolliePaymentProvider implements PaymentProvider {
  readonly code = 'mollie';

  constructor(private readonly options: MollieOptions) {}

  async createCheckout({ customer, returnUrl, ...request }: CheckoutRequest): Promise<Checkout> {
    const { reference } = request;
    const customerId = customer && (customer.id ?? (await this.addCustomer(reference, customer)));
    const payment = molliePaymentSchema.parse(
      await this.ask('POST', '/payments', reference, {
        ...this.toPayment(request),
        redirectUrl: returnUrl,
        sequenceType: customerId ? 'first' : 'oneoff',
        ...(customerId && { customerId }),
      }),
    );
    const checkoutUrl = payment._links?.checkout?.href;
    if (!checkoutUrl) throw new Error('Mollie gave no page to pay on.');
    return { providerPaymentId: payment.id, providerCustomerId: customerId, checkoutUrl };
  }

  async charge({
    providerCustomerId: customerId,
    ...request
  }: PaymentRequest & { providerCustomerId: string }): Promise<{ providerPaymentId: string }> {
    const answer = await this.ask('POST', '/payments', request.reference, {
      ...this.toPayment(request),
      sequenceType: 'recurring',
      customerId,
    });
    return { providerPaymentId: molliePaymentSchema.parse(answer).id };
  }

  /** Always the whole amount, so Mollie itself refuses a second one when the key is forgotten. */
  async refund({ providerPaymentId, ...request }: RefundRequest): Promise<void> {
    const { reference, amountMinor, currency, description } = request;
    await this.ask(
      'POST',
      `/payments/${encodeURIComponent(providerPaymentId)}/refunds`,
      reference,
      {
        amount: { currency, value: toValue(amountMinor) },
        description,
        metadata: { reference },
      },
    );
  }

  async getPayment(id: string): Promise<PaymentNews | undefined> {
    const answer = await this.ask('GET', `/payments/${encodeURIComponent(id)}`);
    if (answer === undefined) return undefined;
    const payment = molliePaymentSchema.parse(answer);
    const amountMinor = toMinor(payment.amount);
    const returned = toMinor(payment.amountRefunded) + toMinor(payment.amountChargedBack);
    const status = mollieStatus[payment.status];
    return {
      status: status === 'paid' && returned >= amountMinor ? 'refunded' : status,
      reference: mollieMetadataSchema.safeParse(payment.metadata).data?.reference ?? null,
      amountMinor,
      currency: payment.amount.currency,
      providerCustomerId: payment.customerId ?? null,
    };
  }

  readWebhook(body: unknown): string | undefined {
    return mollieWebhookSchema.safeParse(body).data?.id;
  }

  private async addCustomer(reference: string, { name, email }: { name: string; email: string }) {
    const answer = await this.ask('POST', '/customers', `${reference}-customer`, { name, email });
    return mollieCustomerSchema.parse(answer).id;
  }

  private toPayment({ reference, amountMinor, currency, description }: PaymentRequest) {
    const { webhookUrl } = this.options;
    return {
      amount: { currency, value: toValue(amountMinor) },
      description,
      metadata: { reference },
      ...(webhookUrl && { webhookUrl }),
    };
  }

  /** Errors say what went wrong and never what was sent, because that holds a name. */
  private async ask(
    method: 'GET' | 'POST',
    path: string,
    idempotencyKey?: string,
    body?: object,
  ): Promise<unknown> {
    const { apiKey, baseUrl = 'https://api.mollie.com/v2' } = this.options;
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (method === 'GET' && (response.status === 404 || response.status === 410)) return undefined;
    // Also a customer that is gone: asking again tomorrow gives the same answer.
    if (method === 'POST' && [404, 410, 422].includes(response.status)) {
      throw new PaymentRejected('Mollie refused the payment.');
    }
    if (!response.ok) throw new Error(`Mollie answered ${response.status}.`);
    return response.json();
  }
}

/** Every payment company whose payments can still change here. */
export type PaymentProviders = ReadonlyMap<PaymentProviderCode, PaymentProvider>;

/** A payment company refuses an address that it cannot reach. */
const isReachable = (url: string) =>
  !/^(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(new URL(url).host);

/** `PAYMENT_PROVIDER` says who takes a new payment. */
export function createPaymentProviders(
  env: {
    NODE_ENV: string;
    APP_URL: string;
    API_URL: string;
    MOLLIE_API_KEY?: string | undefined;
  },
  store: MockPaymentStore,
): PaymentProviders {
  const providers: PaymentProvider[] = [];
  if (env.NODE_ENV !== 'production') providers.push(new MockPaymentProvider(store, env.APP_URL));
  if (env.MOLLIE_API_KEY) {
    const webhookUrl = isReachable(env.API_URL)
      ? `${env.API_URL.replace(/\/$/, '')}/api/v1/webhooks/payments/mollie`
      : undefined;
    providers.push(new MolliePaymentProvider({ apiKey: env.MOLLIE_API_KEY, webhookUrl }));
  }
  return new Map(providers.map((provider) => [provider.code, provider]));
}

/**
 * The code of a present follows from its id and our secret. So the buyer can print it again, and
 * the database holds nothing but a hash.
 */
export const giftCodeFor = (giftId: string, secret: string): string =>
  writeGiftCode(createHmac('sha256', secret).update(`gift:${giftId}`).digest());

/** 80 random bits, so a fast hash is enough to store it safely. */
export const hashGiftCode = (code: string): string =>
  createHash('sha256').update(code).digest('hex');
