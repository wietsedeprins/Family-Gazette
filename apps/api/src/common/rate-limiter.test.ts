import { expect, it } from 'vitest';
import { RateLimiter } from './rate-limiter.js';

const limit = { name: 'login', max: 2, windowSeconds: 60 };

function limiterWith(exec: () => Promise<unknown>) {
  const keys: string[] = [];
  const chain = { incr: (key: string) => (keys.push(key), chain), expire: () => chain, exec };
  return { keys, limiter: new RateLimiter({ multi: () => chain } as never) };
}

it('refuses the first call past the limit', async () => {
  let count = 0;
  const { limiter } = limiterWith(async () => [[null, (count += 1)]]);
  await limiter.consume(limit, 'a');
  await limiter.consume(limit, 'a');
  await expect(limiter.consume(limit, 'a')).rejects.toMatchObject({ status: 429 });
});

it('keeps the subject out of Redis', async () => {
  const { limiter, keys } = limiterWith(async () => [[null, 1]]);
  await limiter.consume(limit, 'lotte@voorbeeld.be');
  expect(keys.join()).not.toContain('lotte');
});

it('refuses when Redis does not answer', async () => {
  const { limiter } = limiterWith(() => Promise.reject(new Error('down')));
  await expect(limiter.consume(limit, 'a')).rejects.toMatchObject({ status: 503 });
});
