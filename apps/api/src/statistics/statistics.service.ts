import { Inject, Injectable } from '@nestjs/common';
import type { VisitEventsRequest } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import { statisticsTimeZone, todayIn } from '@fgos/domain';
import { DATABASE } from '../infrastructure.js';

type CountName = 'consent_yes' | 'consent_no' | 'server_error';

/** Writes down what visitors do who agreed to it. It never learns who they are. */
@Injectable()
export class StatisticsService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async record({ visitorId, events }: VisitEventsRequest): Promise<void> {
    await this.database.visitEvent.createMany({
      data: events.map(({ kind, page, ...event }) => ({
        visitorId,
        kind,
        page,
        source: ('source' in event && event.source) || null,
        loadMs: ('loadMs' in event ? event.loadMs : undefined) ?? null,
      })),
    });
  }

  /** Somebody changed their mind, so what they did before is not ours any more either. */
  async forget(visitorId: string): Promise<void> {
    await this.database.visitEvent.deleteMany({ where: { visitorId } });
  }

  async count(name: CountName): Promise<void> {
    const day = todayIn(statisticsTimeZone);
    await this.database.$executeRaw`
      INSERT INTO daily_counts (day, name, count) VALUES (${day}::date, ${name}, 1)
      ON CONFLICT (day, name) DO UPDATE SET count = daily_counts.count + 1`;
  }
}
