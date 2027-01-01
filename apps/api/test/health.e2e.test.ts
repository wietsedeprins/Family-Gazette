import { existsSync } from 'node:fs';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { loadApiEnv } from '@fgos/config';
import { errorResponseSchema, healthResponseSchema } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
process.env.LOG_LEVEL = 'silent';

async function start(): Promise<NestFastifyApplication> {
  const app = await createApp(loadApiEnv());
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('with the local infrastructure', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await start();
  });
  afterAll(() => app.close());

  it.each(['health', 'ready'])('GET /api/v1/%s reports live dependencies', async (path) => {
    const response = await app.inject({ url: `/api/v1/${path}` });
    expect(response.statusCode).toBe(200);
    expect(healthResponseSchema.parse(response.json())).toEqual({
      status: 'ok',
      dependencies: { database: 'up', redis: 'up' },
    });
  });

  it('uses the error envelope and echoes the correlation id', async () => {
    const headers = { 'x-correlation-id': 'test-request-1' };
    const response = await app.inject({ url: '/api/v1/nope', headers });
    expect(response.statusCode).toBe(404);
    expect(response.headers['x-correlation-id']).toBe('test-request-1');
    const { error } = errorResponseSchema.parse(response.json());
    expect(error).toMatchObject({ code: 'NOT_FOUND', correlationId: 'test-request-1' });
  });

  it('replaces an unsafe correlation id', async () => {
    const headers = { 'x-correlation-id': 'bad id {}' };
    const response = await app.inject({ url: '/api/v1/health', headers });
    expect(response.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('with the database and Redis unreachable', () => {
  let app: NestFastifyApplication;
  const original = { ...process.env };
  beforeAll(async () => {
    process.env.DATABASE_URL = 'postgresql://nobody:nothing@127.0.0.1:1/none';
    process.env.REDIS_URL = 'redis://127.0.0.1:1';
    app = await start();
  });
  afterAll(async () => {
    await app.close();
    process.env = original;
  });

  it('stays alive but is not ready', async () => {
    const health = await app.inject({ url: '/api/v1/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: 'degraded' });
    const ready = await app.inject({ url: '/api/v1/ready' });
    expect(ready.statusCode).toBe(503);
  });
});
