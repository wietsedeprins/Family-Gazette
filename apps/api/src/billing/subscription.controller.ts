import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import {
  type ChoosePlanRequest,
  choosePlanRequestSchema,
  type PageQuery,
  pageQuerySchema,
  type PaymentPage,
  type PaymentView,
  type PlanChoice,
  type PlanList,
  type PlanQuote,
  type Receipt,
  type SubscriptionOverview,
} from '@fgos/contracts';
import { IdempotencyKey } from '../common/idempotency-key.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity, Public } from '../identity/auth.guard.js';
import type { BillingAccess } from './billing-access.service.js';
import { CurrentBilling, RequireBilling } from './billing.guard.js';
import { PaymentService } from './payment.service.js';
import { SubscriptionService } from './subscription.service.js';

@Controller()
export class SubscriptionController {
  constructor(
    @Inject(SubscriptionService) private readonly subscriptions: SubscriptionService,
    @Inject(PaymentService) private readonly payments: PaymentService,
  ) {}

  @Public()
  @Get('plans')
  plans(): PlanList {
    return this.subscriptions.plans();
  }

  @Get('families/:familyId/subscription')
  @RequireBilling('read')
  overview(@CurrentBilling() family: BillingAccess): Promise<SubscriptionOverview> {
    return this.subscriptions.overview(family);
  }

  @Get('families/:familyId/subscription/quote')
  @RequireBilling('manage')
  quote(
    @CurrentBilling() family: BillingAccess,
    @Query(new ZodPipe(choosePlanRequestSchema)) query: ChoosePlanRequest,
  ): Promise<PlanQuote> {
    return this.subscriptions.quote(family, query);
  }

  @Post('families/:familyId/subscription')
  @HttpCode(200)
  @RequireBilling('manage')
  choose(
    @CurrentBilling() family: BillingAccess,
    @CurrentIdentity() { user }: Identity,
    @IdempotencyKey() key: string,
    @Body(new ZodPipe(choosePlanRequestSchema)) body: ChoosePlanRequest,
  ): Promise<PlanChoice> {
    return this.subscriptions.choose(family, user, key, body);
  }

  @Post('families/:familyId/subscription/cancel')
  @HttpCode(200)
  @RequireBilling('manage')
  cancel(@CurrentBilling() family: BillingAccess): Promise<SubscriptionOverview> {
    return this.subscriptions.cancel(family);
  }

  @Get('families/:familyId/payments')
  @RequireBilling('manage')
  list(
    @CurrentBilling() family: BillingAccess,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<PaymentPage> {
    return this.payments.list(family, query);
  }

  /** Presents belong to no family, so these two look at who paid as well. */
  @Get('payments/:paymentId')
  get(@CurrentIdentity() { user }: Identity, @Param('paymentId') id: string): Promise<PaymentView> {
    return this.payments.get(user.id, id);
  }

  @Get('payments/:paymentId/receipt')
  receipt(@CurrentIdentity() { user }: Identity, @Param('paymentId') id: string): Promise<Receipt> {
    return this.payments.receipt(user.id, id);
  }
}
