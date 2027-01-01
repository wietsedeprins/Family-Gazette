import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from '../infrastructure.js';
import { hashToken } from './tokens.js';

export interface RateLimit {
  name: string;
  max: number;
  windowSeconds: number;
}

/** Fixed window in Redis, so the limit holds across API instances. */
@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Pick<Redis, 'multi'>) {}

  /** The subject can hold an address or e-mail, so only its hash reaches Redis. */
  async consume({ name, max, windowSeconds }: RateLimit, subject: string): Promise<void> {
    const key = `ratelimit:${name}:${hashToken(subject)}`;
    let count: unknown;
    try {
      const results = await this.redis.multi().incr(key).expire(key, windowSeconds, 'NX').exec();
      count = results?.[0]?.[1];
    } catch {
      count = undefined;
    }
    // Without a counter, guessing passwords would be unlimited; refuse instead.
    if (typeof count !== 'number') {
      throw new HttpException('Try again later.', HttpStatus.SERVICE_UNAVAILABLE);
    }
    if (count > max) {
      throw new HttpException('Too many attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
