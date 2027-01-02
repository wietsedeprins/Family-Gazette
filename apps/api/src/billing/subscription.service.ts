import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type {
  ChoosePlanRequest,
  PlanChoice,
  PlanList,
  PlanQuote,
  SubscriptionOverview,
  User,
} from '@fgos/contracts';
import {
  endSubscription,
  findLiveSubscription,
  lockBilling,
  paymentData,
  type Prisma,
  type PrismaClient,
} from '@fgos/database';
import {
  type BillingInterval,
  decideChange,
  type Entitlements,
  findPlan,
  giftPrice,
  graceEnd,
  isLive,
  monthsIn,
  type Plan,
  type PlanChange,
  priceOf,
  renews,
  type SubscriptionInterval,
} from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { DATABASE, ENV } from '../infrastructure.js';
import { assertNotArchived, type BillingAccess } from './billing-access.service.js';
import { EntitlementService } from './entitlement.service.js';
import { PaymentService } from './payment.service.js';

const checkoutLimit = { name: 'checkout', max: 30, windowSeconds: 3_600 };
/** A page to pay on that is younger than this is given again instead of a second one. */
const REUSE_MS = 30 * 60_000;

type SubscriptionRow = Prisma.SubscriptionGetPayload<object>;
type Overview = NonNullable<SubscriptionOverview['subscription']>;

const effects = {
  same: 'none',
  keep: 'keep',
  now: 'pay_now',
  later: 'later',
  refused: 'refused',
} as const satisfies Record<PlanChange['kind'], PlanQuote['effect']>;

export const entitlementsView = (entitlements: Entitlements) => ({
  ...entitlements,
  publicationTypes: [...entitlements.publicationTypes],
});

@Injectable()
export class SubscriptionService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'catalogue'>,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
    @Inject(PaymentService) private readonly payments: PaymentService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  plans(): PlanList {
    const { currency, free, plans, giftMonths } = this.env.catalogue;
    return {
      currency,
      free: entitlementsView(free),
      plans: plans.map((plan) => ({
        code: plan.code,
        name: plan.name,
        description: plan.description,
        monthMinor: plan.monthMinor,
        yearMinor: plan.yearMinor,
        entitlements: entitlementsView(plan.entitlements),
        giftPrices: plan.giftable
          ? giftMonths.map((months) => ({ months, amountMinor: giftPrice(plan, months) }))
          : [],
      })),
    };
  }

  overview({ familyId, canManage, canRedeem }: BillingAccess): Promise<SubscriptionOverview> {
    return this.database.$transaction(async (tx) => {
      const row = await findLiveSubscription(tx, familyId);
      return {
        familyId,
        subscription: row && isLive(row, new Date()) ? this.toSubscription(row) : null,
        entitlements: entitlementsView(await this.entitlements.of(tx, familyId)),
        usage: await this.entitlements.usage(tx, familyId),
        canManage,
        canRedeem,
      };
    });
  }

  async quote({ familyId }: BillingAccess, choice: ChoosePlanRequest): Promise<PlanQuote> {
    const current = await findLiveSubscription(this.database, familyId);
    const change = this.decide(current, choice);
    return {
      effect: effects[change.kind],
      amountMinor: change.kind === 'now' ? change.amountMinor : 0,
      creditMinor: change.kind === 'now' ? change.creditMinor : 0,
      currency: this.env.catalogue.currency,
      startsAt: change.kind === 'later' ? change.at.toISOString() : null,
    };
  }

  /** The same key gives the same payment, however often somebody presses the button. */
  async choose(
    actor: BillingAccess,
    user: User,
    key: string,
    choice: ChoosePlanRequest,
  ): Promise<PlanChoice> {
    assertNotArchived(actor);
    await this.limiter.consume(checkoutLimit, actor.userId);
    const { familyId, tenantId, userId } = actor;
    const plan = this.planOf(choice.planCode);
    const idempotencyKey = `family/${familyId}/${key}`;
    const result = await this.database.$transaction(async (tx) => {
      await lockBilling(tx, familyId);
      const earlier = await tx.payment.findUnique({ where: { idempotencyKey } });
      const isSame = (payment: { planCode: string; billingInterval: string }) =>
        payment.planCode === choice.planCode && payment.billingInterval === choice.interval;
      const current = await findLiveSubscription(tx, familyId);
      if (earlier) {
        const ours = isSame(earlier) && earlier.payerUserId === userId;
        if (!ours) throw new ConflictException('This key was used for another choice.');
        if (earlier.status !== 'pending') throw new ConflictException('This payment has ended.');
        return { effect: 'pay_now', paymentId: earlier.id, current } as const;
      }
      const change = this.decide(current, choice);
      if (change.kind === 'refused') {
        throw new ConflictException('A present first has to end before a smaller plan can start.');
      }
      if (change.kind === 'same') return { effect: 'none' } as const;
      await recordAudit(tx, {
        tenantId,
        actorUserId: userId,
        action: 'subscription.chosen',
        resourceType: 'family',
        resourceId: familyId,
        metadata: { plan: plan.code, interval: choice.interval, effect: effects[change.kind] },
      });
      if (change.kind !== 'now') {
        const later = change.kind === 'later';
        // `decideChange` only says this about a subscription that exists.
        if (!current) throw new Error('There is no subscription to change.');
        await tx.subscription.update({
          where: { id: current.id },
          data: {
            cancelAtPeriodEnd: false,
            nextPlanCode: later ? plan.code : null,
            nextInterval: later ? choice.interval : null,
            updatedAt: new Date(),
          },
        });
        return { effect: effects[change.kind] } as const;
      }
      const { purpose, amountMinor, creditMinor } = change;
      const open = await tx.payment.findFirst({
        where: {
          familyId,
          payerUserId: userId,
          status: 'pending',
          checkoutUrl: { not: null },
          purpose,
          // A credit gets smaller by the minute. The page that is open keeps its price.
          createdAt: { gt: new Date(Date.now() - REUSE_MS) },
          planCode: plan.code,
          billingInterval: choice.interval,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (open) return { effect: 'pay_now', paymentId: open.id, current } as const;
      const { id } = await tx.payment.create({
        data: {
          ...paymentData(this.env.catalogue, {
            plan,
            interval: choice.interval,
            months: monthsIn(choice.interval),
            purpose,
            amountMinor,
            creditMinor,
          }),
          familyId,
          tenantId,
          payerUserId: userId,
          subscriptionId: current?.id ?? null,
          renewsFrom: purpose === 'renewal' && current ? current.currentPeriodEnd : null,
          provider: this.payments.provider.code,
          idempotencyKey,
        },
        select: { id: true },
      });
      return { effect: 'pay_now', paymentId: id, current } as const;
    });
    if (result.effect !== 'pay_now') {
      return { effect: result.effect, paymentId: null, checkoutUrl: null };
    }
    const { paymentId, current } = result;
    // A customer at the company belongs to one person, so somebody else gets their own.
    const known =
      current?.provider === this.payments.provider.code && current.paidBy === userId
        ? current.providerCustomerId
        : null;
    const period = choice.interval === 'year' ? 'per jaar' : 'per maand';
    const checkoutUrl = await this.payments.openCheckout(
      paymentId,
      `Family Gazette ${plan.name}, ${period}`,
      { user, id: known },
    );
    return { effect: 'pay_now', paymentId, checkoutUrl };
  }

  /** What was paid for stays until its last day. Without a payment it ends at once. */
  async cancel(actor: BillingAccess): Promise<SubscriptionOverview> {
    const { familyId, tenantId, userId } = actor;
    await this.database.$transaction(async (tx) => {
      await lockBilling(tx, familyId);
      const row = await findLiveSubscription(tx, familyId);
      const now = new Date();
      if (!row || !isLive(row, now)) throw new ConflictException('There is no subscription.');
      if (!renews(row)) return;
      if (row.status === 'past_due' || row.currentPeriodEnd <= now) {
        await endSubscription(tx, row.id, 'cancelled', now);
      } else {
        await tx.subscription.update({
          where: { id: row.id },
          data: { cancelAtPeriodEnd: true, nextPlanCode: null, nextInterval: null, updatedAt: now },
        });
      }
      await recordAudit(tx, {
        tenantId,
        actorUserId: userId,
        action: 'subscription.cancelled',
        resourceType: 'family',
        resourceId: familyId,
        metadata: { plan: row.planCode },
      });
    });
    return this.overview(actor);
  }

  private decide(current: SubscriptionRow | null, { planCode, interval }: ChoosePlanRequest) {
    const target = { plan: this.planOf(planCode), interval };
    return decideChange(this.env.catalogue, current, target, new Date());
  }

  private planOf(code: string): Plan {
    const plan = findPlan(this.env.catalogue, code);
    if (!plan) throw new BadRequestException('Invalid value for: planCode');
    return plan;
  }

  private nameOf(code: string): string {
    return findPlan(this.env.catalogue, code)?.name ?? code;
  }

  private toSubscription(row: SubscriptionRow): Overview {
    const planCode = row.nextPlanCode ?? row.planCode;
    const interval = (row.nextInterval ?? row.billingInterval) as BillingInterval;
    const plan = findPlan(this.env.catalogue, planCode);
    return {
      planCode: row.planCode,
      planName: this.nameOf(row.planCode),
      // The database's check constraints guarantee these two unions.
      interval: row.billingInterval as SubscriptionInterval,
      status: row.status as Overview['status'],
      currentPeriodStart: row.currentPeriodStart.toISOString(),
      currentPeriodEnd: row.currentPeriodEnd.toISOString(),
      renewal:
        renews(row) && plan
          ? { planCode, planName: plan.name, interval, amountMinor: priceOf(plan, interval) }
          : null,
      currency: row.currency,
      graceEndsAt: row.pastDueSince && graceEnd(row.pastDueSince).toISOString(),
    };
  }
}
