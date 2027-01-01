import type { Prisma } from '@fgos/database';
import { recordAudit } from '../common/audit.js';

interface NewOrganization {
  tenantId: string;
  userId: string;
  legalName: string;
  registrationNumber?: string | null;
  billingEmail?: string | null;
}

/** Gives a care account its organization, in the transaction of the caller. */
export async function insertOrganization(
  tx: Prisma.TransactionClient,
  { userId, ...data }: NewOrganization,
) {
  const organization = await tx.organization.create({ data: { ...data, updatedAt: new Date() } });
  await recordAudit(tx, {
    tenantId: data.tenantId,
    actorUserId: userId,
    action: 'organization.created',
    resourceType: 'organization',
    resourceId: organization.id,
  });
  return organization;
}
