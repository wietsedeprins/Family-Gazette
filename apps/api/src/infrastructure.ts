import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { type ApiEnv, loadApiEnv } from '@fgos/config';
import { createDatabase, type PrismaClient, withScope } from '@fgos/database';
import {
  createEmailProvider,
  createPaymentProviders,
  createPrintProviders,
  type EmailProvider,
  type ObjectStorage,
  type PaymentProviders,
  type PrintProviders,
  S3ObjectStorage,
} from '@fgos/integrations';
import { Redis } from 'ioredis';
import { currentScope } from './common/request-context.js';

export const ENV = Symbol('ENV');
export const DATABASE = Symbol('DATABASE');
export const REDIS = Symbol('REDIS');
export const EMAIL = Symbol('EMAIL');
export const STORAGE = Symbol('STORAGE');
export const PRINTERS = Symbol('PRINTERS');
export const PAYMENTS = Symbol('PAYMENTS');

@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: () => loadApiEnv() },
    {
      provide: DATABASE,
      inject: [ENV],
      useFactory: (env: ApiEnv) => withScope(createDatabase(env.DATABASE_URL), currentScope),
    },
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: ApiEnv) => {
        const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, connectTimeout: 2_000 });
        // Without a listener an outage would crash the process; readiness reports it instead.
        redis.on('error', () => undefined);
        return redis;
      },
    },
    {
      provide: EMAIL,
      inject: [ENV],
      useFactory: (env: ApiEnv): EmailProvider => createEmailProvider(env),
    },
    {
      provide: STORAGE,
      inject: [ENV],
      useFactory: (env: ApiEnv): ObjectStorage => S3ObjectStorage.fromEnv(env),
    },
    {
      provide: PRINTERS,
      inject: [ENV, STORAGE],
      useFactory: (env: ApiEnv, storage: ObjectStorage): PrintProviders =>
        createPrintProviders(env, storage),
    },
    {
      provide: PAYMENTS,
      inject: [ENV, REDIS],
      useFactory: (env: ApiEnv, redis: Redis): PaymentProviders =>
        createPaymentProviders(env, redis),
    },
  ],
  exports: [ENV, DATABASE, REDIS, EMAIL, STORAGE, PRINTERS, PAYMENTS],
})
export class InfrastructureModule implements OnApplicationShutdown {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    this.redis.disconnect();
    await this.database.$disconnect();
  }
}
