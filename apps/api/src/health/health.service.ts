import { Inject, Injectable } from '@nestjs/common';
import type { DependencyStatus, HealthResponse } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import type { Redis } from 'ioredis';
import { DATABASE, REDIS } from '../infrastructure.js';

const TIMEOUT_MS = 2_000;

async function probe(check: () => Promise<unknown>): Promise<DependencyStatus> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
  });
  try {
    await Promise.race([check(), timeout]);
    return 'up';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(DATABASE) private readonly database: Pick<PrismaClient, '$queryRaw'>,
    @Inject(REDIS) private readonly redis: Pick<Redis, 'ping'>,
  ) {}

  async check(): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([
      probe(() => this.database.$queryRaw`SELECT 1`),
      probe(() => this.redis.ping()),
    ]);
    const healthy = database === 'up' && redis === 'up';
    return { status: healthy ? 'ok' : 'degraded', dependencies: { database, redis } };
  }
}
