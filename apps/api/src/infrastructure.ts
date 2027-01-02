import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { type ApiEnv, loadApiEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import {
  createEmailProvider,
  createPrintProviders,
  type EmailProvider,
  type ObjectStorage,
  type PrintProviders,
  S3ObjectStorage,
} from '@fgos/integrations';
import { Redis } from 'ioredis';

export const ENV = Symbol('ENV');
export const DATABASE = Symbol('DATABASE');
export const REDIS = Symbol('REDIS');
export const EMAIL = Symbol('EMAIL');
export const STORAGE = Symbol('STORAGE');
export const PRINTERS = Symbol('PRINTERS');

@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: () => loadApiEnv() },
    {
      provide: DATABASE,
      inject: [ENV],
      useFactory: (env: ApiEnv) => createDatabase(env.DATABASE_URL),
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
  ],
  exports: [ENV, DATABASE, REDIS, EMAIL, STORAGE, PRINTERS],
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
