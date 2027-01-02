import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@fgos/database';
import type { FamilyAccess } from './family-member.service.js';

/** Recipients of the family itself, and residents the family agreed to write to. */
export const recipientsOf = ({ familyId }: FamilyAccess): Prisma.RecipientWhereInput => ({
  status: { not: 'archived' },
  OR: [{ familyId }, { residentFamilyLinks: { some: { familyId, status: 'active' } } }],
});

export async function findGazetteRecipient(
  database: Prisma.TransactionClient,
  actor: FamilyAccess,
  id: string,
): Promise<{ displayName: string; preferredLocale: string }> {
  const recipient = await database.recipient.findFirst({
    where: { AND: [{ id }, recipientsOf(actor)] },
    select: { displayName: true, preferredLocale: true },
  });
  if (!recipient) throw new NotFoundException('Not found.');
  return recipient;
}
