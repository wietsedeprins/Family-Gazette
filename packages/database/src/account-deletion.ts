import type { DeletionBlocker } from '@fgos/domain';
import type { Prisma } from '../generated/prisma/client.js';

export interface DeletionPlan {
  /** Others who would be left without anybody in charge. */
  blockers: { reason: DeletionBlocker; name: string }[];
  /** Accounts with nobody else in them. */
  goesAlong: { id: string; name: string }[];
}

/** What the end of somebody's account means for the accounts and families around it. */
export async function planAccountDeletion(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<DeletionPlan> {
  const other = { userId: { not: userId }, status: 'active' };
  const owned = await tx.tenant.findMany({
    where: {
      tenantMemberships: {
        some: { userId, role: 'owner', status: 'active' },
        none: { ...other, role: 'owner' },
      },
    },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      tenantType: true,
      _count: { select: { tenantMemberships: { where: other } } },
      families: {
        where: { familyMembers: { some: other } },
        select: { id: true },
        take: 1,
      },
    },
  });
  const plan: DeletionPlan = { blockers: [], goesAlong: [] };
  for (const { id, name, tenantType, _count, families } of owned) {
    if (tenantType === 'platform') plan.blockers.push({ reason: 'company', name });
    // Its residents have nobody else, so a care home is closed together with us.
    else if (tenantType === 'care_organization')
      plan.blockers.push({ reason: 'organization', name });
    else if (_count.tenantMemberships > 0 || families.length > 0) {
      plan.blockers.push({ reason: 'account', name });
    } else plan.goesAlong.push({ id, name });
  }
  const led = await tx.family.findMany({
    where: {
      tenantId: { notIn: owned.map(({ id }) => id) },
      familyMembers: {
        some: { userId, role: 'family_admin', status: 'active' },
        none: { ...other, role: 'family_admin' },
      },
      AND: { familyMembers: { some: other } },
    },
    orderBy: { name: 'asc' },
    select: { name: true },
  });
  plan.blockers.push(...led.map(({ name }) => ({ reason: 'family' as const, name })));
  return plan;
}
