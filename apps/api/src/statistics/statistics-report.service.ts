import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import type {
  StatisticPage,
  Statistics,
  StatisticsQuery,
  StatisticsTotals,
  VisitSource,
} from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import {
  addDays,
  daysBetween,
  daysInMonth,
  statisticsTimeZone as zone,
  todayIn,
} from '@fgos/domain';
import { DATABASE, ENV } from '../infrastructure.js';

/** Both days count. */
interface Period {
  from: string;
  to: string;
}

const WEEK = 7;

export function periodOf({ weeks = 4, month }: StatisticsQuery, today: string): Period {
  if (!month) return { from: addDays(today, 1 - weeks * WEEK), to: today };
  const [year, number] = month.split('-').map(Number) as [number, number];
  return { from: `${month}-01`, to: `${month}-${daysInMonth(year, number)}` };
}

/** As many days, just before. */
export const periodBefore = ({ from, to }: Period): Period => ({
  from: addDays(from, -daysBetween(from, to) - 1),
  to: addDays(from, -1),
});

/** The first days of the weeks. They are counted back from the end, so the last one is whole. */
export function weeksOf({ from, to }: Period): string[] {
  const starts: string[] = [];
  for (
    let start = addDays(to, 1 - WEEK);
    start > addDays(from, -WEEK);
    start = addDays(start, -WEEK)
  ) {
    starts.unshift(start < from ? from : start);
  }
  return starts;
}

@Injectable()
export class StatisticsReportService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'catalogue'>,
  ) {}

  async get(query: StatisticsQuery): Promise<Statistics> {
    const period = periodOf(query, todayIn(zone));
    const [totals, previous, weeks, counts, sources, visits, accounts, pages] = await Promise.all([
      this.totals(period),
      this.totals(periodBefore(period)),
      this.visitorsPerWeek(period),
      this.dailyCounts(period),
      this.sources(period),
      this.visits(period),
      this.accounts(period),
      this.pages(period),
    ]);
    return {
      ...period,
      currency: this.env.catalogue.currency,
      totals,
      previous,
      weeks,
      consent: { yes: counts.get('consent_yes') ?? 0, no: counts.get('consent_no') ?? 0 },
      sources,
      visits,
      accounts,
      pages,
      serverErrors: counts.get('server_error') ?? 0,
    };
  }

  private async totals({ from, to }: Period): Promise<StatisticsTotals> {
    const { currency } = this.env.catalogue;
    const [row] = await this.database.$queryRaw<[StatisticsTotals]>`
      WITH p AS (
        SELECT ${from}::date::timestamp AT TIME ZONE ${zone} AS a,
          (${to}::date + 1)::timestamp AT TIME ZONE ${zone} AS b
      ), written AS (
        SELECT family_id FROM messages, p WHERE submitted_at >= a AND submitted_at < b
      ), made AS (
        SELECT family_id, series_id FROM editions, p WHERE approved_at >= a AND approved_at < b
      )
      SELECT
        (SELECT count(DISTINCT visitor_id) FROM visit_events, p
          WHERE created_at >= a AND created_at < b)::int AS visitors,
        (SELECT count(*) FROM users, p WHERE created_at >= a AND created_at < b)::int
          AS "newAccounts",
        (SELECT count(*) FROM (
          SELECT family_id FROM written UNION SELECT family_id FROM made
          UNION SELECT r.family_id FROM chat_messages m JOIN chat_rooms r ON r.id = m.room_id, p
            WHERE m.created_at >= a AND m.created_at < b
        ) active)::int AS "activeFamilies",
        (SELECT count(*) FROM written)::int AS messages,
        (SELECT count(*) FROM media_assets, p
          WHERE processing_status = 'ready' AND created_at >= a AND created_at < b)::int AS photos,
        (SELECT count(DISTINCT series_id) FROM made)::int AS gazettes,
        -- A present that was unpacked is counted as a present.
        (SELECT count(*) FROM subscriptions, p
          WHERE billing_interval <> 'once' AND created_at >= a AND created_at < b)::int
          AS "newSubscriptions",
        (SELECT count(DISTINCT resource_id) FROM audit_logs, p
          WHERE action = 'subscription.cancelled' AND created_at >= a AND created_at < b)::int
          AS cancellations,
        (SELECT count(DISTINCT gift_id) FROM payments, p
          WHERE gift_id IS NOT NULL AND paid_at >= a AND paid_at < b)::int AS gifts,
        (SELECT count(*) FROM payments, p
          WHERE status = 'failed' AND updated_at >= a AND updated_at < b)::int AS "failedPayments",
        ((SELECT coalesce(sum(amount_minor), 0) FROM payments, p
          WHERE currency = ${currency} AND paid_at >= a AND paid_at < b)
        - (SELECT coalesce(sum(amount_minor), 0) FROM payments, p
          WHERE currency = ${currency} AND refunded_at >= a AND refunded_at < b))::float8
          AS "receivedMinor"`;
    return row;
  }

  private async visitorsPerWeek(period: Period): Promise<Statistics['weeks']> {
    const starts = weeksOf(period);
    const rows = await this.database.$queryRaw<{ week: number; visitors: number }[]>`
      SELECT ((${period.to}::date - (created_at AT TIME ZONE ${zone})::date) / 7)::int AS week,
        count(DISTINCT visitor_id)::int AS visitors
      FROM visit_events
      WHERE created_at >= ${period.from}::date::timestamp AT TIME ZONE ${zone}
        AND created_at < (${period.to}::date + 1)::timestamp AT TIME ZONE ${zone}
      GROUP BY 1`;
    const ago = new Map(rows.map(({ week, visitors }) => [week, visitors]));
    return starts.map((from, at) => ({ from, visitors: ago.get(starts.length - 1 - at) ?? 0 }));
  }

  private async dailyCounts({ from, to }: Period): Promise<Map<string, number>> {
    const rows = await this.database.dailyCount.groupBy({
      by: ['name'],
      where: { day: { gte: new Date(from), lte: new Date(to) } },
      _sum: { count: true },
    });
    return new Map(rows.map(({ name, _sum }) => [name, _sum.count ?? 0]));
  }

  private async sources({ from, to }: Period): Promise<Statistics['sources']> {
    const rows = await this.database.$queryRaw<{ source: VisitSource; visitors: number }[]>`
      SELECT source, count(*)::int AS visitors FROM (
        SELECT DISTINCT ON (visitor_id) source FROM visit_events
        WHERE source IS NOT NULL
          AND created_at >= ${from}::date::timestamp AT TIME ZONE ${zone}
          AND created_at < (${to}::date + 1)::timestamp AT TIME ZONE ${zone}
        ORDER BY visitor_id, created_at, id
      ) firsts GROUP BY source`;
    const found = new Map(rows.map(({ source, visitors }) => [source, visitors]));
    const of = (source: VisitSource) => found.get(source) ?? 0;
    return {
      invitation: of('invitation'),
      search: of('search'),
      social: of('social'),
      other: of('other'),
      direct: of('direct'),
    };
  }

  private async visits({ from, to }: Period): Promise<Statistics['visits']> {
    const [row] = await this.database.$queryRaw<[Statistics['visits']]>`
      SELECT count(DISTINCT visitor_id)::int AS visitors,
        count(DISTINCT visitor_id) FILTER (WHERE page = 'sign-up' OR kind = 'account')::int
          AS "sawSignUp",
        count(DISTINCT visitor_id) FILTER (WHERE kind = 'account')::int AS "madeAccount"
      FROM visit_events
      WHERE created_at >= ${from}::date::timestamp AT TIME ZONE ${zone}
        AND created_at < (${to}::date + 1)::timestamp AT TIME ZONE ${zone}`;
    return row;
  }

  /** Each step counts only who took the one before, so the steps never go up. */
  private async accounts({ from, to }: Period): Promise<Statistics['accounts']> {
    const [row] = await this.database.$queryRaw<[Statistics['accounts']]>`
      WITH made AS (
        SELECT id FROM users
        WHERE created_at >= ${from}::date::timestamp AT TIME ZONE ${zone}
          AND created_at < (${to}::date + 1)::timestamp AT TIME ZONE ${zone}
      ), steps AS (
        SELECT
          EXISTS (SELECT 1 FROM family_members f WHERE f.user_id = made.id) AS family,
          EXISTS (SELECT 1 FROM messages m
            WHERE m.author_id = made.id AND m.submitted_at IS NOT NULL) AS message,
          EXISTS (SELECT 1 FROM family_members f JOIN editions e ON e.family_id = f.family_id
            WHERE f.user_id = made.id AND e.approved_at IS NOT NULL) AS gazette
        FROM made
      )
      SELECT count(*)::int AS made,
        count(*) FILTER (WHERE family)::int AS "inFamily",
        count(*) FILTER (WHERE family AND message)::int AS "wroteMessage",
        count(*) FILTER (WHERE family AND message AND gazette)::int AS "gotGazette"
      FROM steps`;
    return row;
  }

  private async pages({ from, to }: Period): Promise<Statistics['pages']> {
    const rows = await this.database.$queryRaw<
      { page: StatisticPage; views: number; loadMs: number | null; errors: number }[]
    >`
      SELECT page, count(*) FILTER (WHERE kind = 'page')::int AS views,
        round(percentile_cont(0.75) WITHIN GROUP (ORDER BY load_ms))::int AS "loadMs",
        count(*) FILTER (WHERE kind = 'error')::int AS errors
      FROM visit_events
      WHERE created_at >= ${from}::date::timestamp AT TIME ZONE ${zone}
        AND created_at < (${to}::date + 1)::timestamp AT TIME ZONE ${zone}
      GROUP BY page ORDER BY views DESC, page`;
    return rows;
  }
}
