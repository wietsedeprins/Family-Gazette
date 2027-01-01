import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import type { HealthResponse } from '@fgos/contracts';
import type { FastifyReply } from 'fastify';
import { Public } from '../identity/auth.guard.js';
import { HealthService } from './health.service.js';

@Public()
@Controller()
export class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  /** Liveness: 200 as long as the process answers, with the dependency status as information. */
  @Get('health')
  getHealth(): Promise<HealthResponse> {
    return this.health.check();
  }

  /** Readiness: 503 tells a load balancer to send traffic elsewhere. */
  @Get('ready')
  async getReady(@Res({ passthrough: true }) reply: FastifyReply): Promise<HealthResponse> {
    const result = await this.health.check();
    if (result.status !== 'ok') void reply.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
