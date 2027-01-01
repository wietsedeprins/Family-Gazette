import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { type ApiEnv, loadApiEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { Redis } from 'ioredis';

export const ENV = Symbol('ENV');
export const DATABASE = Symbol('DATABASE');
export const REDIS = Symbol('REDIS');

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
  ],
  exports: [ENV, DATABASE, REDIS],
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
