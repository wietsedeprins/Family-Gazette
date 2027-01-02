import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { PageQuery, PaymentPage, PaymentView, Receipt } from '@fgos/contracts';
import { PaymentMismatch, type Prisma, type PrismaClient, refreshPayment } from '@fgos/database';
import type {
  PaymentProviderCode,
  PaymentPurpose,
  PaymentStatus,
  SubscriptionInterval,
} from '@fgos/domain';
import type { PaymentProvider, PaymentProviders } from '@fgos/integrations';
import type { User } from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { isUuid } from '../common/uuid.js';
import { DATABASE, ENV, PAYMENTS } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { type BillingAccess, BillingAccessService } from './billing-access.service.js';

type PaymentRow = Prisma.PaymentGetPayload<object>;

/** Messages about payments that we do not know. Each one costs a question to the company. */
const unknownLimit = { name: 'payment-webhook-unknown', max: 120, windowSeconds: 60 };
const open = ['pending', 'authorized'];

const toPayment = (row: PaymentRow, userId: string): PaymentView => ({
  id: row.id,
  familyId: row.familyId,
  giftId: row.giftId,
  // The database's check constraints guarantee these three unions.
  purpose: row.purpose as PaymentPurpose,
  planName: row.planName,
  interval: row.billingInterval as SubscriptionInterval,
  months: row.months,
  amountMinor: row.amountMinor,
  creditMinor: row.creditMinor,
  currency: row.currency,
  status: row.status as PaymentStatus,
  createdAt: row.createdAt.toISOString(),
  paidAt: row.paidAt?.toISOString() ?? null,
  receiptNumber: row.receiptNumber,
  checkoutUrl: row.status === 'pending' && row.payerUserId === userId ? row.checkoutUrl : null,
});

/** Payments, and every way in which we hear how they end. */
@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(ENV) private readonly env: ApiEnv,
    @Inject(PAYMENTS) private readonly providers: PaymentProviders,
    @Inject(BillingAccessService) private readonly access: BillingAccessService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  /** Who takes a new payment. */
  get provider(): PaymentProvider {
    return this.providerOf(this.env.PAYMENT_PROVIDER);
  }

  /**
   * Gives the page to pay on. Comes after the transaction that wrote the payment down: when the
   * company is away, asking again with the same key goes on from here.
   */
  async openCheckout(
    paymentId: string,
    description: string,
    customer: { user: User; id: string | null } | null,
  ): Promise<string> {
    const payment = await this.database.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.checkoutUrl) return payment.checkoutUrl;
    try {
      const checkout = await this.providerOf(payment.provider).createCheckout({
        reference: payment.id,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        description,
        returnUrl: `${this.env.APP_URL.replace(/\/$/, '')}/betaling/${payment.id}`,
        customer: customer && {
          id: customer.id,
          name: customer.user.displayName,
          email: customer.user.email,
        },
      });
      await this.database.payment.update({ where: { id: paymentId }, data: checkout });
      return checkout.checkoutUrl;
    } catch (error) {
      // What the company answered can repeat a name, so only the kind of error is logged.
      const name = error instanceof Error ? error.name : 'UnknownError';
      this.logger.error(`Payment ${paymentId} got no page (${name})`);
      throw new ServiceUnavailableException('Paying does not work right now. Try again later.');
    }
  }

  async list({ familyId, userId }: BillingAccess, query: PageQuery): Promise<PaymentPage> {
    const after = query.cursor
      ? await this.database.payment.findFirst({
          where: { id: query.cursor, familyId },
          select: { createdAt: true },
        })
      : undefined;
    if (after === null) throw new BadRequestException('Invalid value for: cursor');
    const rows = await this.database.payment.findMany({
      where: {
        familyId,
        ...(after &&
          query.cursor && {
            OR: [
              { createdAt: { lt: after.createdAt } },
              { createdAt: after.createdAt, id: { lt: query.cursor } },
            ],
          }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    return toPage(rows, query.limit, (row) => toPayment(row, userId));
  }

  /** People come back before the company tells us anything, so an open payment is asked about. */
  async get(userId: string, id: string): Promise<PaymentView> {
    const payment = await this.find(userId, id);
    if (!open.includes(payment.status) || !payment.providerPaymentId) {
      return toPayment(payment, userId);
    }
    await this.refresh(payment.provider, { id, providerPaymentId: payment.providerPaymentId })
      // The last thing we know is a fine answer too.
      .catch((error: unknown) => this.report(id, error));
    return toPayment(await this.find(userId, id), userId);
  }

  async receipt(userId: string, id: string): Promise<Receipt> {
    const payment = await this.find(userId, id);
    const { receiptNumber, paidAt, payerUserId } = payment;
    if (!receiptNumber || !paidAt) throw new ConflictException('This is not paid yet.');
    const buyer = payerUserId
      ? await this.database.user.findUnique({
          where: { id: payerUserId },
          select: { displayName: true, email: true },
        })
      : null;
    const { SELLER_NAME, SELLER_ADDRESS, SELLER_VAT_NUMBER } = this.env;
    return {
      number: receiptNumber,
      paidAt: paidAt.toISOString(),
      refundedAt: payment.refundedAt?.toISOString() ?? null,
      seller: { name: SELLER_NAME, address: SELLER_ADDRESS, vatNumber: SELLER_VAT_NUMBER },
      buyer: buyer && { name: buyer.displayName, email: buyer.email },
      purpose: payment.purpose as PaymentPurpose,
      planName: payment.planName,
      interval: payment.billingInterval as SubscriptionInterval,
      months: payment.months,
      creditMinor: payment.creditMinor,
      netMinor: payment.amountMinor - payment.vatMinor,
      vatMinor: payment.vatMinor,
      vatRateBasisPoints: payment.vatRateBasisPoints,
      vatCountry: payment.vatCountry,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
    };
  }

  /**
   * A message says no more than that something changed, and anybody can send one. So its only
   * effect is that we ask the company ourselves. Twice the same message does nothing twice.
   */
  async receive(code: string, body: unknown): Promise<void> {
    const provider = this.providers.get(code as PaymentProviderCode);
    if (!provider) throw new NotFoundException('Not found.');
    const providerPaymentId = provider.readWebhook(body);
    if (!providerPaymentId) throw new BadRequestException('Invalid value for: id');
    const known = await this.database.payment.findUnique({
      where: { provider_providerPaymentId: { provider: code, providerPaymentId } },
      select: { id: true },
    });
    const payment = known ?? (await this.adopt(provider, providerPaymentId));
    // Nothing to do, and no answer that tells a stranger so.
    if (!payment) return;
    try {
      await this.refresh(code, { id: payment.id, providerPaymentId });
    } catch (error) {
      this.report(payment.id, error);
      // Asks for the same message again, except when that would never help.
      if (!(error instanceof PaymentMismatch)) {
        throw new ServiceUnavailableException('Try again later.');
      }
    }
  }

  /** The company can be faster than our own note of its id. */
  private async adopt(
    provider: PaymentProvider,
    providerPaymentId: string,
  ): Promise<{ id: string } | undefined> {
    await this.limiter.consume(unknownLimit, provider.code);
    const news = await provider.getPayment(providerPaymentId).catch(() => {
      throw new HttpException('Try again later.', HttpStatus.SERVICE_UNAVAILABLE);
    });
    if (!news?.reference || !isUuid(news.reference)) return undefined;
    const { count } = await this.database.payment.updateMany({
      where: { id: news.reference, provider: provider.code, providerPaymentId: null },
      data: { providerPaymentId },
    });
    return count === 1 ? { id: news.reference } : undefined;
  }

  private async refresh(
    code: string,
    payment: { id: string; providerPaymentId: string },
  ): Promise<void> {
    await refreshPayment(this.database, this.providerOf(code), payment, {
      catalogue: this.env.catalogue,
    });
  }

  private report(paymentId: string, error: unknown): void {
    const name = error instanceof Error ? error.name : 'UnknownError';
    this.logger.error(`Payment ${paymentId} could not be checked (${name})`);
  }

  private providerOf(code: string): PaymentProvider {
    const provider = this.providers.get(code as PaymentProviderCode);
    if (!provider) throw new ServiceUnavailableException('Paying does not work right now.');
    return provider;
  }

  /** For who paid, and for who manages the account of the family that it was for. */
  private async find(userId: string, id: string): Promise<PaymentRow> {
    const payment = isUuid(id)
      ? await this.database.payment.findUnique({ where: { id } })
      : undefined;
    if (!payment) throw new NotFoundException('Not found.');
    if (payment.payerUserId === userId) return payment;
    const access = payment.familyId && (await this.access.find(userId, payment.familyId));
    if (!access || !access.canManage) throw new NotFoundException('Not found.');
    return payment;
  }
}
