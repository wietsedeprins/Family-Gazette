import { Body, Controller, Get, HttpCode, Inject, Ip, Post, Query } from '@nestjs/common';
import {
  type ConsentAnswerRequest,
  consentAnswerRequestSchema,
  type ForgetVisitorRequest,
  forgetVisitorRequestSchema,
  type Statistics,
  type StatisticsQuery,
  statisticsQuerySchema,
  type VisitEventsRequest,
  visitEventsRequestSchema,
} from '@fgos/contracts';
import { RequirePlatformAdmin } from '../common/platform.guard.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Public } from '../identity/auth.guard.js';
import { StatisticsReportService } from './statistics-report.service.js';
import { StatisticsService } from './statistics.service.js';

// A care home shares one address. The address itself is counted for a quarter and never stored.
const limits = {
  events: { name: 'visit-events', max: 600, windowSeconds: 900 },
  answers: { name: 'visit-answers', max: 30, windowSeconds: 3_600 },
};

@Public()
@Controller('statistics')
export class StatisticsController {
  constructor(
    @Inject(StatisticsService) private readonly statistics: StatisticsService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  @Post('events')
  @HttpCode(204)
  async record(
    @Ip() ip: string,
    @Body(new ZodPipe(visitEventsRequestSchema)) body: VisitEventsRequest,
  ): Promise<void> {
    await this.limiter.consume(limits.events, ip);
    await this.statistics.record(body);
  }

  @Post('consent')
  @HttpCode(204)
  async answer(
    @Ip() ip: string,
    @Body(new ZodPipe(consentAnswerRequestSchema)) { answer }: ConsentAnswerRequest,
  ): Promise<void> {
    await this.limiter.consume(limits.answers, ip);
    await this.statistics.count(answer === 'yes' ? 'consent_yes' : 'consent_no');
  }

  @Post('forget')
  @HttpCode(204)
  async forget(
    @Ip() ip: string,
    @Body(new ZodPipe(forgetVisitorRequestSchema)) { visitorId }: ForgetVisitorRequest,
  ): Promise<void> {
    await this.limiter.consume(limits.answers, ip);
    await this.statistics.forget(visitorId);
  }
}

/** Numbers about everybody together. Nobody can be found in them. */
@Controller('admin/statistics')
@RequirePlatformAdmin()
export class StatisticsReportController {
  constructor(@Inject(StatisticsReportService) private readonly reports: StatisticsReportService) {}

  @Get()
  get(@Query(new ZodPipe(statisticsQuerySchema)) query: StatisticsQuery): Promise<Statistics> {
    return this.reports.get(query);
  }
}
