import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { defaultCatalogue, loadApiEnv } from '@fgos/config';
import { authResponseSchema, type AuthResponse } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import type { MockEmailProvider, ObjectStorage } from '@fgos/integrations';
import type { Redis } from 'ioredis';
import { createApp } from '../src/create-app.js';
import { AssistanceQueue } from '../src/assistance/assistance-queue.js';
import { MediaQueue } from '../src/content/media-queue.js';
import { DataQueue } from '../src/privacy/data-queue.js';
import { PrintQueue } from '../src/printing/print-queue.js';
import { PublicationQueue } from '../src/publication/publication-queue.js';
import { DATABASE, EMAIL, REDIS, STORAGE } from '../src/infrastructure.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
// Tests read mail from memory, whatever the local .env sends it to.
process.env.EMAIL_PROVIDER = 'mock';
// An external printer that nobody answers for: only its messages to us are real here.
export const printSecret = 'een-geheim-voor-de-proefdrukker-buiten';
Object.assign(process.env, {
  PRINT_PROVIDER: 'mock',
  PRINT_API_URL: 'http://localhost:1',
  PRINT_API_KEY: 'een-sleutel-voor-de-drukker',
  PRINT_WEBHOOK_SECRET: printSecret,
});
// Tests that are not about limits use a plan with room for all they do.
const roomy = {
  ...defaultCatalogue.plans[2],
  code: 'ruim',
  name: 'Ruim',
  giftable: false,
  entitlements: {
    recipients: 200,
    imagesPerMessage: 10,
    messagesPerMonth: null,
    gazettesPerMonth: 31,
    publicationTypes: ['gazette', 'yearbook', 'special'],
    printsPerMonth: 1_000,
  },
};
const plansFile = join(tmpdir(), `fgos-plans-${process.pid}-${randomUUID()}.json`);
writeFileSync(
  plansFile,
  JSON.stringify({ ...defaultCatalogue, plans: [...defaultCatalogue.plans, roomy] }),
);
process.env.PLANS_FILE = plansFile;
process.env.PAYMENT_PROVIDER = 'mock';
export const metricsToken = 'een-geheim-voor-de-meter';
process.env.METRICS_TOKEN = metricsToken;
// A Redis database of their own, or a worker that happens to run would take the photos.
process.env.REDIS_URL = new URL('/1', process.env.REDIS_URL).href;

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

  get mail(): MockEmailProvider {
    return this.app.get<MockEmailProvider>(EMAIL);
  }

  get storage(): ObjectStorage {
    return this.app.get<ObjectStorage>(STORAGE);
  }

  /** Whether a photo waits for the worker. */
  async queuedMedia(mediaId: string): Promise<boolean> {
    return this.app.get(MediaQueue).has(mediaId);
  }

  /** Whether a translation or a layout run waits for the worker. */
  async queuedAssistance(id: string): Promise<boolean> {
    return this.app.get(AssistanceQueue).has(id);
  }

  /** Whether pages (`compose`) or files for print (`render`) wait for the worker. */
  async queuedEdition(job: 'compose' | 'render', id: string): Promise<boolean> {
    return this.app.get(PublicationQueue).has(`${job}-${id}`);
  }

  /** Whether an order waits to be handed to its printer (`submit`) or taken back (`cancel`). */
  async queuedPrint(job: 'submit' | 'cancel', reference: string): Promise<boolean> {
    return this.app.get(PrintQueue).has(`${job}-${reference}`);
  }

  /** Whether a copy of somebody's data waits to be made. */
  async queuedExport(requestId: string): Promise<boolean> {
    return this.app.get(DataQueue).has(requestId);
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
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options: {
      token?: string;
      body?: unknown;
      address?: string;
      host?: string;
      headers?: Record<string, string>;
    } = {},
  ) {
    const response = await this.app.inject({
      method,
      url: `/api/v1${path}`,
      remoteAddress: options.address ?? randomAddress(),
      headers: {
        ...(options.token && { authorization: `Bearer ${options.token}` }),
        ...(options.host && { host: options.host }),
        ...(options.body !== undefined && { 'content-type': 'application/json' }),
        ...options.headers,
      },
      ...(options.body !== undefined && { payload: options.body as object | string }),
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

  /** The family that comes with a new family account. Without a plan it has the free limits. */
  async createFamily(
    token: string,
    planCode: string | null = 'ruim',
  ): Promise<{ id: string; tenantId: string }> {
    const tenantId = await this.createTenant(token);
    const family = await this.database.family.findFirstOrThrow({
      where: { tenantId },
      select: { id: true, tenantId: true },
    });
    if (planCode) await this.subscribe(family, planCode);
    return family;
  }

  /** As if somebody had paid for it. */
  async subscribe({ id, tenantId }: { id: string; tenantId: string }, planCode: string) {
    const start = new Date();
    return this.database.subscription.create({
      data: {
        familyId: id,
        tenantId,
        planCode,
        status: 'active',
        billingInterval: 'month',
        currentPeriodStart: start,
        currentPeriodEnd: new Date(start.getTime() + 30 * 24 * 60 * 60 * 1_000),
      },
    });
  }

  async addFamilyMember(familyId: string, userId: string, role: string): Promise<string> {
    return (await this.database.familyMember.create({ data: { familyId, userId, role } })).id;
  }

  /** The token in the last invitation that was mailed to this address. */
  lastInvitationToken(email: string): string {
    const message = this.mail.sent.findLast(({ to }) => to === email.toLowerCase());
    return /\/uitnodiging\/(?:bewoner\/|team\/)?([\w-]+)/.exec(message?.text ?? '')?.[1] ?? '';
  }
}
