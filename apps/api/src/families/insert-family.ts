import type { Prisma } from '@fgos/database';
import { recordAudit } from '../common/audit.js';
import { createSlug } from '../common/slug.js';

interface NewFamily {
  tenantId: string;
  userId: string;
  name: string;
  timezone?: string;
}

/** Creates a family whose creator is its first admin, in the transaction of the caller. */
export async function insertFamily(
  tx: Prisma.TransactionClient,
  { tenantId, userId, name, timezone }: NewFamily,
) {
  const now = new Date();
  const family = await tx.family.create({
    data: {
      tenantId,
      name,
      slug: createSlug(name),
      createdBy: userId,
      updatedAt: now,
      ...(timezone && { timezone }),
      familyMembers: { create: { userId, role: 'family_admin', joinedAt: now } },
      chatRoom: { create: {} },
    },
  });
  await recordAudit(tx, {
    tenantId,
    actorUserId: userId,
    action: 'family.created',
    resourceType: 'family',
    resourceId: family.id,
  });
  return family;
}
