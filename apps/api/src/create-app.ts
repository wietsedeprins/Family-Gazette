import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { ApiEnv } from '@fgos/config';
import { LogController } from 'fastify';
import { AppModule } from './app.module.js';
import { runInRequest } from './common/request-context.js';
import { ErrorFilter } from './error.filter.js';
import { Metrics } from './health/metrics.js';
import { StatisticsService } from './statistics/statistics.service.js';

const SAFE_ID = /^[\w-]{8,64}$/;

export async function createApp(
  env: ApiEnv,
  logStream?: { write(line: string): void },
): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    logger: {
      level: env.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
      ...(logStream && { stream: logStream }),
    },
    // Believing X-Forwarded-For without a proxy in front would let anyone dodge the rate limits.
    trustProxy: (_address: string, hop: number) => hop < env.TRUST_PROXY_HOPS,
    // Only accept a caller's id when it is harmless to echo and log.
    genReqId: (request: IncomingMessage) => {
      const supplied = request.headers['x-correlation-id'];
      return typeof supplied === 'string' && SAFE_ID.test(supplied) ? supplied : randomUUID();
    },
    logController: new LogController({ requestIdLogLabel: 'correlation_id' }),
  });
  adapter.getInstance().addHook('onRequest', async (request, reply) => {
    reply.header('x-correlation-id', request.id);
  });
  // After the body was read, because reading it would lose the context again.
  adapter
    .getInstance()
    .addHook('preHandler', (request, _reply, done) => runInRequest(request.id, done));

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: ['error', 'warn'],
    // A signature covers the exact bytes that were sent.
    rawBody: true,
  });
  const metrics = app.get(Metrics);
  const statistics = app.get(StatisticsService, { strict: false });
  adapter.getInstance().addHook('onResponse', (request, reply, done) => {
    const { url } = request.routeOptions;
    metrics.observe(request.method, url, reply.statusCode, reply.elapsedTime / 1_000);
    // 503 is how we say that the database or Redis is away, and then there is nowhere to count.
    if (reply.statusCode >= 500 && reply.statusCode !== 503) {
      statistics.count('server_error').catch(() => undefined);
    }
    done();
  });
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: env.APP_URL, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  return app;
}
