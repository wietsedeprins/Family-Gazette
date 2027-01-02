import type { Prisma } from '@fgos/database';

const toDay = (date: Date) => date.toISOString().slice(0, 10);

/** The messages of a gazette, oldest first. A day starts when it starts for the family. */
export function messagesInPeriod(
  database: Prisma.TransactionClient,
  familyId: string,
  { periodStart, periodEnd }: { periodStart: Date; periodEnd: Date },
  limit: number,
): Promise<{ id: string; updated_at: Date; day: string }[]> {
  return database.$queryRaw`
    SELECT m.id, m.updated_at, to_char(m.submitted_at AT TIME ZONE f.timezone, 'YYYY-MM-DD') AS day
    FROM messages m JOIN families f ON f.id = m.family_id
    WHERE m.family_id = ${familyId}::uuid AND m.status = 'submitted'
      AND m.submitted_at >= (${toDay(periodStart)}::date::timestamp AT TIME ZONE f.timezone)
      AND m.submitted_at < ((${toDay(periodEnd)}::date + 1)::timestamp AT TIME ZONE f.timezone)
    ORDER BY m.submitted_at, m.id
    LIMIT ${limit}`;
}
