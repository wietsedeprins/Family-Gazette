import { Body, Controller, Get, HttpCode, Inject, Ip, Post, Query } from '@nestjs/common';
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
import { CurrentIdentity, type Identity, Public } from '../identity/auth.guard.js';
import { WithdrawalService } from './withdrawal.service.js';

// Enough for a care home behind one address, and too little to try the numbers of receipts.
const limit = { name: 'withdrawal', max: 10, windowSeconds: 3_600 };

@Controller()
export class WithdrawalController {
  constructor(
    @Inject(WithdrawalService) private readonly withdrawals: WithdrawalService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  /** Without signing in: nobody may have to look for a password to withdraw. */
  @Public()
  @Post('withdrawals')
  @HttpCode(200)
  async withdraw(
    @Ip() ip: string,
    @Body(new ZodPipe(withdrawalRequestSchema)) body: WithdrawalRequest,
  ): Promise<Withdrawal> {
    await this.limiter.consume(limit, ip);
    return this.withdrawals.withdraw(body);
  }

  @Get('me/purchases')
  purchases(
    @CurrentIdentity() { user }: Identity,
    @Query(new ZodPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<PurchasePage> {
    return this.withdrawals.purchases(user.id, query);
  }
}
