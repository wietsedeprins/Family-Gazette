import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@fgos/database';
import type { FamilyAccess } from './family-member.service.js';

/** A recipient of the family itself, or a resident the family agreed to write to. */
export async function findGazetteRecipient(
  database: Prisma.TransactionClient,
  { familyId }: FamilyAccess,
  id: string,
): Promise<{ displayName: string; preferredLocale: string }> {
  const recipient = await database.recipient.findFirst({
    where: {
      id,
      status: { not: 'archived' },
      OR: [{ familyId }, { residentFamilyLinks: { some: { familyId, status: 'active' } } }],
    },
    select: { displayName: true, preferredLocale: true },
  });
  if (!recipient) throw new NotFoundException('Not found.');
  return recipient;
}
