import { afterEach, describe, expect, it, vi } from 'vitest';
import { HealthService } from './health.service.js';

const service = (query: () => Promise<unknown>, ping: () => Promise<string>) =>
  new HealthService({ $queryRaw: query } as never, { ping } as never);

describe('HealthService', () => {
  afterEach(() => vi.useRealTimers());

  it('is ok when both dependencies answer', async () => {
    const result = await service(
      async () => [1],
      async () => 'PONG',
    ).check();
    expect(result).toEqual({ status: 'ok', dependencies: { database: 'up', redis: 'up' } });
  });

  it('names the dependency that fails', async () => {
    const result = await service(
      async () => Promise.reject(new Error('refused')),
      async () => 'PONG',
    ).check();
    expect(result).toEqual({ status: 'degraded', dependencies: { database: 'down', redis: 'up' } });
  });

  it('gives up on a dependency that hangs', async () => {
    vi.useFakeTimers();
    const pending = service(
      async () => [1],
      () => new Promise<string>(() => undefined),
    ).check();
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await pending).dependencies.redis).toBe('down');
  });
});
