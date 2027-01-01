import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnv } from '@fgos/config';
import { QueueEvents } from 'bullmq';
import { expect, it } from 'vitest';
import { createSystemQueue, createSystemWorker } from '../src/system-queue.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

it('processes a ping through Redis', async () => {
  const { REDIS_URL } = loadEnv();
  const name = `system-test-${randomUUID()}`;
  const queue = createSystemQueue(REDIS_URL, name);
  const events = new QueueEvents(name, { connection: { url: REDIS_URL } });
  const worker = createSystemWorker(REDIS_URL, name);
  try {
    await events.waitUntilReady();
    const job = await queue.add('ping', {});
    expect(await job.waitUntilFinished(events, 5_000)).toBe('pong');
  } finally {
    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }
});
