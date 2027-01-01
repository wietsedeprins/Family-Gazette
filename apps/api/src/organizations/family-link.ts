import type { Prisma } from '@fgos/database';
import { recordAudit } from '../common/audit.js';
import { notFound, type ResidentAccess, visibleResidents } from './organization-access.js';

/** Makes changes to one resident and their links wait for each other, and checks access again. */
export async function lockResident(tx: Prisma.TransactionClient, access: ResidentAccess) {
  const { residentId: id } = access;
  await tx.$queryRaw`SELECT 1 FROM recipients WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await tx.recipient.findFirst({
    where: { id, ...visibleResidents(access) },
    select: { siteId: true, status: true, updatedAt: true },
  });
  if (!row?.siteId) throw notFound();
  return { ...row, siteId: row.siteId };
}

interface LinkEvent {
  linkId: string;
  organizationTenantId: string;
  familyId: string;
  actorUserId: string;
  action: 'resident_link.consented' | 'resident_link.updated' | 'resident_link.revoked';
  metadata?: Record<string, string>;
}

/** A link touches two accounts, so each finds it in its own audit trail. */
export async function auditLink(tx: Prisma.TransactionClient, event: LinkEvent): Promise<void> {
  const { linkId, organizationTenantId, familyId, actorUserId, action, metadata } = event;
  const family = await tx.family.findUniqueOrThrow({
    where: { id: familyId },
    select: { tenantId: true },
  });
  for (const tenantId of [organizationTenantId, family.tenantId]) {
    await recordAudit(tx, {
      tenantId,
      actorUserId,
      action,
      resourceType: 'resident_link',
      resourceId: linkId,
      metadata: { familyId, ...metadata },
    });
  }
}

/** Revokes every active link and open invitation of a resident whose row is locked. */
export async function endAllLinks(
  tx: Prisma.TransactionClient,
  { residentId: recipientId, tenantId, userId }: ResidentAccess,
  now: Date,
): Promise<void> {
  const links = await tx.residentFamilyLink.findMany({
    where: { recipientId, status: 'active' },
    select: { id: true, familyId: true },
  });
  await tx.residentFamilyLink.updateMany({
    where: { recipientId, status: 'active' },
    data: {
      status: 'revoked',
      revokedAt: now,
      revokedBy: userId,
      revokedSide: 'organization',
      updatedAt: now,
    },
  });
  for (const { id, familyId } of links) {
    await auditLink(tx, {
      linkId: id,
      organizationTenantId: tenantId,
      familyId,
      actorUserId: userId,
      action: 'resident_link.revoked',
      metadata: { side: 'organization', reason: 'resident_archived' },
    });
  }
  await tx.residentLinkInvitation.updateMany({
    where: { recipientId, acceptedAt: null, declinedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });
}
