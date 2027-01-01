import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { loadApiEnv } from '@fgos/config';
import { authResponseSchema, type AuthResponse } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import type { Redis } from 'ioredis';
import { createApp } from '../src/create-app.js';
import { DATABASE, REDIS } from '../src/infrastructure.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

export const password = 'een-lang-wachtwoord';

const randomAddress = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`;

export class TestApi {
  readonly logs: string[] = [];
  private app!: NestFastifyApplication;

  static async start(): Promise<TestApi> {
    const api = new TestApi();
    const env = { ...loadApiEnv(), LOG_LEVEL: 'debug' as const };
    api.app = await createApp(env, { write: (line) => void api.logs.push(line) });
    await api.app.init();
    await api.app.getHttpAdapter().getInstance().ready();
    return api;
  }

  get database(): PrismaClient {
    return this.app.get<PrismaClient>(DATABASE);
  }

  /** Lets the next run start from zero when a test used a fixed address. */
  async clearRateLimits(): Promise<void> {
    const redis = this.app.get<Redis>(REDIS);
    const keys = await redis.keys('ratelimit:*');
    if (keys.length > 0) await redis.del(...keys);
  }

  close(): Promise<void> {
    return this.app.close();
  }

  /** Each call comes from a new address unless a test is about the rate limits. */
  async call(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    options: { token?: string; body?: unknown; address?: string } = {},
  ) {
    const response = await this.app.inject({
      method,
      url: `/api/v1${path}`,
      remoteAddress: options.address ?? randomAddress(),
      headers: {
        ...(options.token && { authorization: `Bearer ${options.token}` }),
        ...(options.body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(options.body !== undefined && { payload: options.body as object }),
    });
    return {
      status: response.statusCode,
      text: response.body,
      json: <T = Record<string, unknown>>() => response.json<T>(),
    };
  }

  async register(displayName = 'Lotte'): Promise<AuthResponse> {
    const body = { email: `${randomUUID()}@voorbeeld.be`, password, displayName };
    const response = await this.call('POST', '/auth/register', { body });
    if (response.status !== 201) throw new Error(`Registration failed: ${response.text}`);
    return authResponseSchema.parse(response.json());
  }

  async createTenant(token: string, type = 'consumer'): Promise<string> {
    const body = { name: 'Familie Peeters', type };
    const response = await this.call('POST', '/tenants', { token, body });
    return response.json<{ id: string }>().id;
  }

  /** Adds a member directly, for tests that are not about invitations. */
  async addMember(tenantId: string, userId: string, role: string): Promise<string> {
    const data = { tenantId, userId, role };
    return (await this.database.tenantMembership.create({ data })).id;
  }
}
