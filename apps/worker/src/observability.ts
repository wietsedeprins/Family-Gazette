import { timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { PrismaClient } from '@fgos/database';
import { workQueues } from '@fgos/domain';
import { type Job, Queue, type Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { collectDefaultMetrics, Gauge, Histogram, Registry } from 'prom-client';

export type Log = (level: 'info' | 'warn' | 'error', message: string, extra?: object) => void;

interface Observed {
  database: PrismaClient;
  redis: Redis;
  redisUrl: string;
  token?: string | undefined;
}

/** What the worker tells about itself: whether it lives, whether it can work, and how it goes. */
export class Observability {
  private readonly registry = new Registry();
  private readonly queues: Queue[];
  private server?: Server;

  private readonly jobs = new Histogram({
    name: 'job_duration_seconds',
    help: 'Time that one attempt took.',
    labelNames: ['queue', 'job', 'outcome'] as const,
    buckets: [0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300],
    registers: [this.registry],
  });

  constructor(private readonly observed: Observed) {
    collectDefaultMetrics({ register: this.registry });
    this.queues = workQueues.map((name) => {
      const queue = new Queue(name, {
        connection: {
          url: observed.redisUrl,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        },
      });
      // Without a listener an outage would crash the process.
      queue.on('error', () => undefined);
      return queue;
    });
    this.addGauges();
  }

  /** Writes a line for every finished job, and measures it. Never what is in the job. */
  watch(worker: Worker, log: Log): void {
    const queue = worker.name;
    const measure = (job: Job, outcome: 'completed' | 'failed') => {
      const seconds = ((job.finishedOn ?? Date.now()) - (job.processedOn ?? Date.now())) / 1_000;
      this.jobs.observe({ queue, job: job.name, outcome }, Math.max(0, seconds));
      return { queue, job: job.name, jobId: job.id, seconds, ...correlation(job) };
    };
    worker.on('ready', () => log('info', 'worker ready', { queue }));
    worker.on('completed', (job) => {
      const line = measure(job, 'completed');
      // The rounds run every minute and have nothing to tell.
      if (!job.repeatJobKey) log('info', 'job done', line);
    });
    worker.on('failed', (job, error) => {
      log('error', 'job failed', {
        ...(job ? { ...measure(job, 'failed'), attempt: job.attemptsMade } : { queue }),
        error: error.name,
      });
    });
    worker.on('error', (error) => log('error', 'worker error', { queue, error: error.name }));
  }

  /** A port that is taken is no reason to leave the work undone. */
  listen(port: number, log: Log): void {
    this.server = createServer((request, response) => {
      const answer = (status: number, type: string, body: string) =>
        response.writeHead(status, { 'content-type': type }).end(body);
      const json = (status: number, body: object) =>
        answer(status, 'application/json', JSON.stringify(body));
      const respond = async () => {
        if (request.method !== 'GET') return json(404, { status: 'not_found' });
        switch (request.url) {
          case '/health':
            return json(200, { status: 'ok' });
          case '/ready': {
            const ready = await this.isReady();
            return json(ready ? 200 : 503, { status: ready ? 'ok' : 'degraded' });
          }
          case '/metrics':
            if (this.mayRead(request.headers.authorization)) {
              return answer(200, this.registry.contentType, await this.registry.metrics());
            }
        }
        return json(404, { status: 'not_found' });
      };
      respond().catch((error: unknown) => {
        log('error', 'no answer', { error: error instanceof Error ? error.name : 'unknown' });
        if (!response.headersSent) json(500, { status: 'error' });
      });
    });
    this.server.on('error', (error: NodeJS.ErrnoException) =>
      log('warn', 'no health page', { port, error: error.code }),
    );
    this.server.listen(port);
  }

  get address() {
    return this.server?.address();
  }

  async close(): Promise<void> {
    this.server?.close();
    await Promise.all(this.queues.map((queue) => queue.close()));
  }

  private async isReady(): Promise<boolean> {
    const late = new Promise<never>((_resolve, reject) =>
      setTimeout(() => reject(new Error('timeout')), 2_000).unref(),
    );
    const checks = [this.observed.database.$queryRaw`SELECT 1`, this.observed.redis.ping()];
    return Promise.race([Promise.all(checks), late]).then(
      () => true,
      () => false,
    );
  }

  private mayRead(authorization = ''): boolean {
    const { token } = this.observed;
    if (!token) return false;
    const [given, expected] = [Buffer.from(authorization), Buffer.from(`Bearer ${token}`)];
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  /** Counted when somebody looks. What does not answer is left out, so the rest still shows. */
  private addGauges(): void {
    const { database } = this.observed;
    const { queues } = this;
    const registers = [this.registry];
    new Gauge({
      name: 'queue_jobs',
      help: 'Jobs per queue and state.',
      labelNames: ['queue', 'state'] as const,
      registers,
      async collect() {
        this.reset();
        await Promise.allSettled(
          queues.map(async (queue) => {
            const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
            for (const [state, count] of Object.entries(counts)) {
              this.set({ queue: queue.name, state }, count);
            }
          }),
        );
      },
    });
    new Gauge({
      name: 'print_orders',
      help: 'Print orders per status.',
      labelNames: ['status'] as const,
      registers,
      async collect() {
        this.reset();
        const rows = await database.printOrder
          .groupBy({ by: ['status'], _count: true })
          .catch(() => []);
        for (const { status, _count } of rows) this.set({ status }, _count);
      },
    });
    new Gauge({
      name: 'print_turnaround_seconds',
      help: 'Average time from order to shipment, of what was shipped in the last 30 days.',
      registers,
      async collect() {
        this.reset();
        const [row] = await database.$queryRaw<{ seconds: number | null }[]>`
          SELECT EXTRACT(EPOCH FROM avg(shipped_at - created_at))::float8 AS seconds
          FROM print_orders WHERE shipped_at > now() - interval '30 days'`.catch(() => []);
        if (row?.seconds != null) this.set(row.seconds);
      },
    });
    new Gauge({
      name: 'provider_cost_micros',
      help: 'What translations and layout help cost this calendar month, in millionths of a euro.',
      labelNames: ['provider', 'purpose'] as const,
      registers,
      async collect() {
        this.reset();
        const now = new Date();
        const rows = await database.providerCall
          .groupBy({
            by: ['provider', 'purpose'],
            where: {
              startedAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth())) },
            },
            _sum: { costMicros: true },
          })
          .catch(() => []);
        for (const { provider, purpose, _sum } of rows) {
          this.set({ provider, purpose }, _sum.costMicros ?? 0);
        }
      },
    });
  }
}

/** The id of the request that asked for the work, so its lines can be found together. */
function correlation({ data }: Job): { correlation_id?: string } {
  const id: unknown = (data as { correlationId?: unknown } | null)?.correlationId;
  return typeof id === 'string' ? { correlation_id: id } : {};
}
