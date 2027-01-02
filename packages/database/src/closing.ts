import type { Closing } from '@fgos/domain';
import type { Prisma } from '../generated/prisma/client.js';

/** Who wrote how much for the gazette of now. A day starts when it starts for the family. */
export async function messagesForClosing(
  tx: Prisma.TransactionClient,
  familyId: string,
  { opensOn, closesOn }: Pick<Closing, 'opensOn' | 'closesOn'>,
): Promise<Map<string, number>> {
  const rows = await tx.$queryRaw<{ author_id: string; count: number }[]>`
    SELECT m.author_id, count(*)::int AS count
    FROM messages m JOIN families f ON f.id = m.family_id
    WHERE m.family_id = ${familyId}::uuid AND m.status = 'submitted'
      AND m.submitted_at >= (${opensOn}::date::timestamp AT TIME ZONE f.timezone)
      AND m.submitted_at < ((${closesOn}::date + 1)::timestamp AT TIME ZONE f.timezone)
    GROUP BY m.author_id`;
  return new Map(rows.map((row) => [row.author_id, row.count]));
}

/** Who gets the gazette of a family, for `gazetteNameOf`. */
export const gazetteReaderFields = {
  name: true,
  recipients: { where: { status: 'active' }, select: { displayName: true }, take: 2 },
  residentFamilyLinks: {
    where: { status: 'active', recipients: { status: 'active' } },
    select: { recipients: { select: { displayName: true } } },
    take: 2,
  },
} satisfies Prisma.FamilySelect;

/** 'De krant van Oma Jeanne', or of the family when more people get it. Null when nobody does. */
export function gazetteNameOf(
  family: Prisma.FamilyGetPayload<{ select: typeof gazetteReaderFields }>,
): string | null {
  const [reader, another] = [
    ...family.recipients,
    ...family.residentFamilyLinks.map(({ recipients }) => recipients),
  ];
  return reader ? (another ? family.name : reader.displayName) : null;
}
