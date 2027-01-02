import {
  BadRequestException,
  ConflictException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type {
  CreateGift,
  Gift,
  GiftCheckout,
  GiftDetail,
  GiftPage,
  GiftPreview,
  PageQuery,
  SubscriptionOverview,
  User,
} from '@fgos/contracts';
import {
  addPeriod,
  findLiveSubscription,
  lockBilling,
  paymentData,
  type Prisma,
  type PrismaClient,
} from '@fgos/database';
import {
  findPlan,
  type GiftDelivery,
  giftPrice,
  type GiftStatus,
  isLive,
  readGiftCode,
} from '@fgos/domain';
import { giftCodeFor, hashGiftCode } from '@fgos/integrations';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { isUuid } from '../common/uuid.js';
import { DATABASE, ENV } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { assertNotArchived, BillingAccessService } from './billing-access.service.js';
import { PaymentService } from './payment.service.js';
import { entitlementsView, SubscriptionService } from './subscription.service.js';

const buyLimit = { name: 'gift-checkout', max: 20, windowSeconds: 3_600 };

const fields = {
  payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } },
} satisfies Prisma.GiftSubscriptionInclude;
type GiftRow = Prisma.GiftSubscriptionGetPayload<{ include: typeof fields }>;

const isExpired = ({ status, expiresAt }: Pick<GiftRow, 'status' | 'expiresAt'>, now: Date) =>
  status === 'active' && expiresAt !== null && expiresAt <= now;

@Injectable()
export class GiftService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'catalogue' | 'GIFT_CODE_SECRET'>,
    @Inject(PaymentService) private readonly payments: PaymentService,
    @Inject(SubscriptionService) private readonly subscriptions: SubscriptionService,
    @Inject(BillingAccessService) private readonly access: BillingAccessService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  /** Anybody with an account can give a present, also without a family of their own. */
  async buy(user: User, key: string, wishes: CreateGift): Promise<GiftCheckout> {
    await this.limiter.consume(buyLimit, user.id);
    const { catalogue, GIFT_CODE_SECRET } = this.env;
    const { planCode, months, delivery } = wishes;
    const plan = findPlan(catalogue, planCode);
    if (!plan?.giftable) throw new BadRequestException('Invalid value for: planCode');
    if (!catalogue.giftMonths.includes(months)) {
      throw new BadRequestException('Invalid value for: months');
    }
    const idempotencyKey = `gift/${user.id}/${key}`;
    const { giftId, paymentId } = await this.database.$transaction(async (tx) => {
      // The same person who presses twice waits here.
      await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${user.id}::uuid FOR UPDATE`;
      const earlier = await tx.payment.findUnique({
        where: { idempotencyKey },
        include: { giftSubscriptions: true },
      });
      if (earlier) {
        const gift = earlier.giftSubscriptions;
        const same =
          gift?.planCode === planCode &&
          gift.months === months &&
          gift.recipientName === wishes.recipientName;
        if (!same) throw new ConflictException('This key was used for another present.');
        if (earlier.status !== 'pending') throw new ConflictException('This payment has ended.');
        return { giftId: gift.id, paymentId: earlier.id };
      }
      const id = crypto.randomUUID();
      const amountMinor = giftPrice(plan, months);
      await tx.giftSubscription.create({
        data: {
          id,
          purchaserUserId: user.id,
          planCode,
          months,
          amountMinor,
          currency: catalogue.currency,
          senderName: wishes.senderName,
          recipientName: wishes.recipientName,
          giftMessage: wishes.message || null,
          delivery,
          recipientEmail: delivery === 'email' ? wishes.recipientEmail : null,
          redeemTokenHash: hashGiftCode(giftCodeFor(id, GIFT_CODE_SECRET)),
        },
      });
      const payment = await tx.payment.create({
        data: {
          ...paymentData(catalogue, {
            plan,
            interval: 'once',
            months,
            purpose: 'gift',
            amountMinor,
          }),
          giftId: id,
          payerUserId: user.id,
          provider: this.payments.provider.code,
          idempotencyKey,
        },
        select: { id: true },
      });
      await recordAudit(tx, {
        actorUserId: user.id,
        action: 'gift.bought',
        resourceType: 'gift',
        resourceId: id,
        metadata: { plan: planCode, months: String(months) },
      });
      return { giftId: id, paymentId: payment.id };
    });
    const checkoutUrl = await this.payments.openCheckout(
      paymentId,
      `Family Gazette cadeau: ${plan.name}, ${months} maanden`,
      null,
    );
    return { giftId, paymentId, checkoutUrl };
  }

  async list(user: User, { cursor, limit }: PageQuery): Promise<GiftPage> {
    const mine = { purchaserUserId: user.id };
    const after = cursor
      ? await this.database.giftSubscription.findFirst({
          where: { id: cursor, ...mine },
          select: { createdAt: true },
        })
      : undefined;
    if (after === null) throw new BadRequestException('Invalid value for: cursor');
    const rows = await this.database.giftSubscription.findMany({
      where: {
        ...mine,
        ...(after &&
          cursor && {
            OR: [
              { createdAt: { lt: after.createdAt } },
              { createdAt: after.createdAt, id: { lt: cursor } },
            ],
          }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: fields,
    });
    return toPage(rows, limit, (row: GiftRow) => this.toGift(row));
  }

  async get(user: User, id: string): Promise<GiftDetail> {
    const row = isUuid(id)
      ? await this.database.giftSubscription.findFirst({
          where: { id, purchaserUserId: user.id },
          include: fields,
        })
      : undefined;
    if (!row) throw new NotFoundException('Not found.');
    const gift = this.toGift(row);
    const code = gift.status === 'active' ? giftCodeFor(id, this.env.GIFT_CODE_SECRET) : null;
    return { ...gift, code };
  }

  async preview(text: string): Promise<GiftPreview> {
    const row = await this.findByCode(this.database, text);
    const plan = findPlan(this.env.catalogue, row.planCode);
    return {
      planName: plan?.name ?? row.planCode,
      months: row.months,
      senderName: row.senderName,
      recipientName: row.recipientName,
      message: row.giftMessage ?? '',
      entitlements: entitlementsView(plan?.entitlements ?? this.env.catalogue.free),
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  /** Once. The family and the present are both locked, so a second time always finds it used. */
  async redeem(user: User, text: string, familyId: string): Promise<SubscriptionOverview> {
    const actor = await this.access.find(user.id, familyId);
    if (!actor?.canRedeem) throw new NotFoundException('Not found.');
    assertNotArchived(actor);
    await this.database.$transaction(async (tx) => {
      await lockBilling(tx, familyId);
      const { id } = await this.findByCode(tx, text);
      await tx.$queryRaw`SELECT 1 FROM gift_subscriptions WHERE id = ${id}::uuid FOR UPDATE`;
      const gift = await this.findByCode(tx, text);
      const now = new Date();
      const current = await findLiveSubscription(tx, familyId);
      if (current && isLive(current, now) && current.planCode !== gift.planCode) {
        throw new ConflictException('This family has another plan. Use the present when it ends.');
      }
      const added = await addPeriod(
        tx,
        {
          familyId,
          tenantId: actor.tenantId,
          planCode: gift.planCode,
          billingInterval: 'once',
          months: gift.months,
          amountMinor: gift.amountMinor,
          creditMinor: 0,
          currency: gift.currency,
          purpose: 'gift',
          provider: this.payments.provider.code,
          providerCustomerId: null,
          payerUserId: null,
        },
        now,
      );
      await tx.giftSubscription.update({
        where: { id },
        data: {
          status: 'redeemed',
          redeemedAt: now,
          redeemedBy: user.id,
          startsAt: now,
          subscriptionId: added?.subscriptionId ?? null,
          ...(added?.replaced && { replaced: added.replaced }),
          updatedAt: now,
        },
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: user.id,
        action: 'gift.redeemed',
        resourceType: 'gift',
        resourceId: id,
        metadata: { plan: gift.planCode, months: String(gift.months) },
      });
    });
    return this.subscriptions.overview(actor);
  }

  /** Says why a code does not work only to who has one that was real. */
  private async findByCode(tx: Prisma.TransactionClient, text: string) {
    const code = readGiftCode(text);
    const row = code
      ? await tx.giftSubscription.findUnique({ where: { redeemTokenHash: hashGiftCode(code) } })
      : null;
    if (!row || row.status === 'pending' || row.status === 'void' || !row.expiresAt) {
      throw new NotFoundException('This code does not exist.');
    }
    if (row.status === 'redeemed') throw new ConflictException('This present is already unpacked.');
    if (isExpired(row, new Date())) throw new GoneException('This present has expired.');
    return { ...row, expiresAt: row.expiresAt };
  }

  private toGift(row: GiftRow): Gift {
    return {
      id: row.id,
      paymentId: row.payments[0]?.id ?? null,
      planCode: row.planCode,
      planName: findPlan(this.env.catalogue, row.planCode)?.name ?? row.planCode,
      months: row.months,
      amountMinor: row.amountMinor,
      currency: row.currency,
      senderName: row.senderName,
      recipientName: row.recipientName,
      message: row.giftMessage ?? '',
      // The database's check constraints guarantee these two unions.
      delivery: row.delivery as GiftDelivery,
      recipientEmail: row.recipientEmail,
      status: isExpired(row, new Date()) ? 'expired' : (row.status as GiftStatus),
      expiresAt: row.expiresAt?.toISOString() ?? null,
      redeemedAt: row.redeemedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
