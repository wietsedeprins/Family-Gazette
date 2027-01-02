import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadWorkerEnv } from '@fgos/config';
import { createDatabase } from '@fgos/database';
import { Queue, QueueEvents, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { expect, it, vi } from 'vitest';
import { type Log, Observability } from '../src/observability.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
const env = loadWorkerEnv();
const token = 'een-geheim-voor-de-meter';

function start(log: Log, port = 0) {
  const database = createDatabase(env.DATABASE_URL);
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  redis.on('error', () => undefined);
  const observability = new Observability({ database, redis, redisUrl: env.REDIS_URL, token });
  observability.listen(port, log);
  const stop = async () => {
    await observability.close();
    redis.disconnect();
    await database.$disconnect();
  };
  return { observability, stop };
}

it('tells how the work goes, with the id of the request and nothing else', async () => {
  const lines: { message: string; extra: object }[] = [];
  const log: Log = (_level, message, extra = {}) => void lines.push({ message, extra });
  const { observability, stop } = start(log);
  const name = `test-${randomUUID()}`;
  const connection = { url: env.REDIS_URL };
  const queue = new Queue(name, { connection });
  const events = new QueueEvents(name, { connection });
  const worker = new Worker(
    name,
    async ({ name: job }) => {
      if (job === 'bad') throw new TypeError('Het geheim van oma');
    },
    { connection: { ...connection, maxRetriesPerRequest: null } },
  );
  observability.watch(worker, log);
  try {
    await events.waitUntilReady();
    const data = { body: 'geheim', correlationId: 'verzoek-12345' };
    await (await queue.add('good', data)).waitUntilFinished(events);
    await expect((await queue.add('bad', data)).waitUntilFinished(events)).rejects.toThrow();
    await vi.waitFor(() => expect(lines.at(-1)?.message).toBe('job failed'));
    expect(lines).toContainEqual({
      message: 'job done',
      extra: expect.objectContaining({ queue: name, job: 'good', correlation_id: 'verzoek-12345' }),
    });
    expect(lines.at(-1)?.extra).toMatchObject({ job: 'bad', error: 'TypeError' });
    expect(JSON.stringify(lines)).not.toContain('geheim');

    const base = `http://localhost:${(observability.address as AddressInfo).port}`;
    const read = (path: string, authorization = '') =>
      fetch(`${base}${path}`, { headers: { authorization } });
    expect((await read('/health')).status).toBe(200);
    expect(await (await read('/ready')).json()).toEqual({ status: 'ok' });
    expect((await read('/metrics')).status).toBe(404);
    expect((await read('/metrics', 'Bearer geraden')).status).toBe(404);
    const metrics = await (await read('/metrics', `Bearer ${token}`)).text();
    expect(metrics).toContain(
      `job_duration_seconds_count{queue="${name}",job="bad",outcome="failed"} 1`,
    );
    expect(metrics).toContain('queue_jobs{queue="data-requests",state="waiting"}');
  } finally {
    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
    await stop();
  }
});

it('works on when the port is taken', async () => {
  const other = createServer();
  await new Promise<void>((resolve) => void other.listen(0, resolve));
  const log = vi.fn<Log>();
  const { stop } = start(log, (other.address() as AddressInfo).port);
  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledWith('warn', 'no health page', expect.anything()),
  );
  await stop();
  other.close();
});
