import { Body, Controller, Get, HttpCode, Inject, Ip, Param, Post, Query } from '@nestjs/common';
import {
  type CreateGift,
  createGiftRequestSchema,
  type GiftCheckout,
  type GiftCodeRequest,
  giftCodeRequestSchema,
  type GiftDetail,
  type GiftPage,
  type GiftPreview,
  type PageQuery,
  pageQuerySchema,
  type RedeemGiftRequest,
  redeemGiftRequestSchema,
  type SubscriptionOverview,
} from '@fgos/contracts';
import { IdempotencyKey } from '../common/idempotency-key.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity, Public } from '../identity/auth.guard.js';
import { GiftService } from './gift.service.js';

// A code cannot be guessed. These keep somebody from trying all the same.
const limits = {
  preview: { name: 'gift-preview', max: 30, windowSeconds: 900 },
  redeem: { name: 'gift-redeem', max: 20, windowSeconds: 900 },
};

/** Codes are in the body, not the URL, so they stay out of the request log. */
@Controller('gifts')
export class GiftController {
  constructor(
    @Inject(GiftService) private readonly gifts: GiftService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  @Post()
  buy(
    @CurrentIdentity() { user }: Identity,
    @IdempotencyKey() key: string,
    @Body(new ZodPipe(createGiftRequestSchema)) body: CreateGift,
  ): Promise<GiftCheckout> {
    return this.gifts.buy(user, key, body);
  }

  @Get()
  list(
    @CurrentIdentity() { user }: Identity,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<GiftPage> {
    return this.gifts.list(user, query);
  }

  @Get(':giftId')
  get(@CurrentIdentity() { user }: Identity, @Param('giftId') id: string): Promise<GiftDetail> {
    return this.gifts.get(user, id);
  }

  @Public()
  @Post('preview')
  @HttpCode(200)
  async preview(
    @Ip() ip: string,
    @Body(new ZodPipe(giftCodeRequestSchema)) { code }: GiftCodeRequest,
  ): Promise<GiftPreview> {
    await this.limiter.consume(limits.preview, ip);
    return this.gifts.preview(code);
  }

  @Post('redeem')
  @HttpCode(200)
  async redeem(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(redeemGiftRequestSchema)) { code, familyId }: RedeemGiftRequest,
  ): Promise<SubscriptionOverview> {
    await this.limiter.consume(limits.redeem, user.id);
    return this.gifts.redeem(user, code, familyId);
  }
}
