import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Env } from '@fgos/config';
import { LogController } from 'fastify';
import { AppModule } from './app.module.js';
import { ErrorFilter } from './error.filter.js';

const SAFE_ID = /^[\w-]{8,64}$/;

export async function createApp(env: Env): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    logger: { level: env.LOG_LEVEL, redact: ['req.headers.authorization', 'req.headers.cookie'] },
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

  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: ['error', 'warn'],
  });
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: env.APP_URL });
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  return app;
}
