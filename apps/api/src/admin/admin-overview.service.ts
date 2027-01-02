import { Inject, Injectable } from '@nestjs/common';
import type { AdminOverview } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import { DATABASE } from '../infrastructure.js';
import { QueueMonitor } from './queue-monitor.js';

const DAY = 24 * 60 * 60 * 1_000;

@Injectable()
export class AdminOverviewService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(QueueMonitor) private readonly monitor: QueueMonitor,
  ) {}

  async get(): Promise<AdminOverview> {
    const db = this.database;
    const yesterday = new Date(Date.now() - DAY);
    const [
      people,
      families,
      accounts,
      editions,
      printOrders,
      subscriptions,
      auditLogs,
      failedPrintOrders,
      failedEditions,
      openPayments,
      pastDueSubscriptions,
      scheduledDeletions,
      failedExports,
      queues,
    ] = await Promise.all([
      db.user.count({ where: { status: { not: 'deleted' } } }),
      db.family.count({ where: { status: { not: 'archived' } } }),
      db.tenant.count({ where: { tenantType: { not: 'platform' } } }),
      db.edition.count({ where: { status: { not: 'cancelled' } } }),
      db.printOrder.count({ where: { status: { notIn: ['delivered', 'cancelled'] } } }),
      db.subscription.count({ where: { status: { in: ['trialing', 'active', 'past_due'] } } }),
      db.auditLog.count({ where: { createdAt: { gt: yesterday } } }),
      db.printOrder.count({ where: { status: 'failed' } }),
      db.edition.count({ where: { status: 'failed' } }),
      db.payment.count({ where: { status: 'pending', createdAt: { lt: yesterday } } }),
      db.subscription.count({ where: { status: 'past_due' } }),
      db.dataRequest.count({ where: { kind: 'deletion', status: 'scheduled' } }),
      db.dataRequest.count({ where: { kind: 'export', status: 'failed' } }),
      this.monitor.counts(),
    ]);
    return {
      counts: {
        people,
        families,
        accounts,
        editions,
        printOrders,
        subscriptions,
        auditLogs,
      },
      attention: {
        failedPrintOrders,
        failedEditions,
        openPayments,
        pastDueSubscriptions,
        scheduledDeletions,
        failedExports,
      },
      queues,
    };
  }
}
