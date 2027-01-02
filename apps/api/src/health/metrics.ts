import { timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Get,
  Headers,
  Inject,
  Injectable,
  NotFoundException,
  Res,
} from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type { FastifyReply } from 'fastify';
import { collectDefaultMetrics, Histogram, Registry } from 'prom-client';
import { hashToken } from '../common/tokens.js';
import { Public } from '../identity/auth.guard.js';
import { ENV } from '../infrastructure.js';

/** How busy and how fast the API is. Labels never hold an id, a name or an address. */
@Injectable()
export class Metrics {
  readonly registry = new Registry();
  private readonly requests = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Time to answer a request.',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry });
  }

  /** The pattern of the route, such as `/families/:familyId`. */
  observe(method: string, route: string | undefined, status: number, seconds: number): void {
    this.requests.observe({ method, route: route ?? 'unknown', status: String(status) }, seconds);
  }
}

@Public()
@Controller('metrics')
export class MetricsController {
  constructor(
    @Inject(Metrics) private readonly metrics: Metrics,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'METRICS_TOKEN'>,
  ) {}

  @Get()
  async read(
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<string> {
    const token = this.env.METRICS_TOKEN;
    const given = Buffer.from(hashToken(authorization ?? ''));
    if (!token || !timingSafeEqual(given, Buffer.from(hashToken(`Bearer ${token}`)))) {
      throw new NotFoundException('Not found.');
    }
    void reply.header('content-type', this.metrics.registry.contentType);
    return this.metrics.registry.metrics();
  }
}
