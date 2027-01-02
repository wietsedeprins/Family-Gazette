import { Body, Controller, Get, HttpCode, Inject, Post, Query } from '@nestjs/common';
import {
  type PageQuery,
  pageQuerySchema,
  type PurchasePage,
  type Withdrawal,
  type WithdrawalRequest,
  withdrawalRequestSchema,
} from '@fgos/contracts';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentIdentity, type Identity } from '../identity/auth.guard.js';
import { WithdrawalService } from './withdrawal.service.js';

// More than anybody buys in an hour, and too little to fill our mailbox.
const limit = { name: 'withdrawal', max: 10, windowSeconds: 3_600 };

@Controller()
export class WithdrawalController {
  constructor(
    @Inject(WithdrawalService) private readonly withdrawals: WithdrawalService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  @Post('withdrawals')
  @HttpCode(200)
  async withdraw(
    @CurrentIdentity() { user }: Identity,
    @Body(new ZodPipe(withdrawalRequestSchema)) body: WithdrawalRequest,
  ): Promise<Withdrawal> {
    await this.limiter.consume(limit, user.id);
    return this.withdrawals.withdraw(user.id, body);
  }

  @Get('me/purchases')
  purchases(
    @CurrentIdentity() { user }: Identity,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<PurchasePage> {
    return this.withdrawals.purchases(user.id, query);
  }
}
