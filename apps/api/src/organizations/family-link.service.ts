import { Inject, Injectable } from '@nestjs/common';
import type {
  FamilyLink,
  FamilyLinkPage,
  FamilyLinkQuery,
  LinkedResident,
  LinkedResidentPage,
  PageQuery,
  UpdateLinkedResidentRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import type { DeliveryMode, LinkScope, LinkStatus } from '@fgos/domain';
import { isUuid } from '../common/uuid.js';
import type { FamilyAccess } from '../families/family-member.service.js';
import { assertCurrent } from '../families/family.service.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { auditLink } from './family-link.js';
import { notFound, type ResidentAccess } from './organization-access.js';

const organizationView = {
  families: { select: { name: true } },
  consenter: { select: { displayName: true } },
} as const;
type OrganizationRow = Prisma.ResidentFamilyLinkGetPayload<{ include: typeof organizationView }>;

const toFamilyLink = (row: OrganizationRow): FamilyLink => ({
  id: row.id,
  familyName: row.families.name,
  relationshipLabel: row.relationshipLabel ?? '',
  accessScope: row.accessScope as LinkScope,
  organizationMayPrint: row.organizationMayPrint,
  status: row.status as LinkStatus,
  consentedByName: row.consenter?.displayName ?? null,
  consentedAt: row.consentedAt?.toISOString() ?? null,
  consentVersion: row.consentVersion,
  revokedAt: row.revokedAt?.toISOString() ?? null,
  revokedSide: row.revokedSide as FamilyLink['revokedSide'],
});

const familyView = {
  recipients: {
    select: {
      id: true,
      displayName: true,
      preferredLocale: true,
      deliveryMode: true,
      organizationSites: { select: { name: true } },
      organizations: { select: { legalName: true, tenantId: true } },
    },
  },
} as const;
type FamilyRow = Prisma.ResidentFamilyLinkGetPayload<{ include: typeof familyView }>;

const toLinkedResident = ({ recipients: resident, ...link }: FamilyRow): LinkedResident => ({
  id: resident.id,
  displayName: resident.displayName,
  organizationName: resident.organizations?.legalName ?? '',
  siteName: resident.organizationSites?.name ?? '',
  locale: resident.preferredLocale,
  deliveryMode: resident.deliveryMode as DeliveryMode,
  relationshipLabel: link.relationshipLabel ?? '',
  accessScope: link.accessScope as LinkScope,
  organizationMayPrint: link.organizationMayPrint,
  linkedAt: (link.consentedAt ?? link.createdAt).toISOString(),
  updatedAt: link.updatedAt.toISOString(),
});

/** The one definition of a link that works. Later sprints use it before reading or writing. */
const working = (familyId: string, recipientId?: string) => ({
  familyId,
  status: 'active',
  ...(recipientId && { recipientId }),
  recipients: {
    status: { not: 'archived' },
    organizations: { tenants: { status: 'active' } },
  },
});

@Injectable()
export class FamilyLinkService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async listForResident(
    { residentId: recipientId }: ResidentAccess,
    { cursor, limit, status }: FamilyLinkQuery,
  ): Promise<FamilyLinkPage> {
    const rows = await this.database.residentFamilyLink.findMany({
      where: { recipientId, status, ...(cursor && { id: { gt: cursor } }) },
      orderBy: { id: 'asc' },
      take: limit + 1,
      include: organizationView,
    });
    return toPage(rows, limit, toFamilyLink);
  }

  revokeForResident(actor: ResidentAccess, linkId: string): Promise<void> {
    if (!isUuid(linkId)) throw notFound();
    const where = { id: linkId, recipientId: actor.residentId, status: 'active' };
    return this.revoke(where, actor.userId, 'organization');
  }

  async listForFamily(
    { familyId }: FamilyAccess,
    { cursor, limit }: PageQuery,
  ): Promise<LinkedResidentPage> {
    // A family has a resident at most once, so the resident's id can be the cursor.
    const rows = await this.database.residentFamilyLink.findMany({
      where: { ...working(familyId), ...(cursor && { recipientId: { gt: cursor } }) },
      orderBy: { recipientId: 'asc' },
      take: limit + 1,
      include: familyView,
    });
    const residents = rows.map(toLinkedResident);
    return toPage(residents, limit, (resident) => resident);
  }

  async getForFamily({ familyId }: FamilyAccess, residentId: string): Promise<LinkedResident> {
    if (!isUuid(residentId)) throw notFound();
    const row = await this.database.residentFamilyLink.findFirst({
      where: working(familyId, residentId),
      include: familyView,
    });
    if (!row) throw notFound();
    return toLinkedResident(row);
  }

  updateForFamily(
    actor: FamilyAccess,
    residentId: string,
    { updatedAt, organizationMayPrint }: UpdateLinkedResidentRequest,
  ): Promise<LinkedResident> {
    if (!isUuid(residentId)) throw notFound();
    return this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM recipients WHERE id = ${residentId}::uuid FOR UPDATE`;
      const stored = await tx.residentFamilyLink.findFirst({
        where: working(actor.familyId, residentId),
      });
      if (!stored) throw notFound();
      assertCurrent(stored.updatedAt, updatedAt);
      const row = await tx.residentFamilyLink.update({
        where: { id: stored.id },
        data: { organizationMayPrint, updatedAt: new Date() },
        include: familyView,
      });
      await auditLink(tx, {
        linkId: row.id,
        organizationTenantId: row.recipients.organizations?.tenantId ?? '',
        familyId: actor.familyId,
        actorUserId: actor.userId,
        action: 'resident_link.updated',
        metadata: { organizationMayPrint: String(organizationMayPrint) },
      });
      return toLinkedResident(row);
    });
  }

  /** Also possible for an archived family: withdrawing consent must never be blocked. */
  revokeForFamily(actor: FamilyAccess, residentId: string): Promise<void> {
    if (!isUuid(residentId)) throw notFound();
    const where = { recipientId: residentId, familyId: actor.familyId, status: 'active' };
    return this.revoke(where, actor.userId, 'family');
  }

  private revoke(
    where: Prisma.ResidentFamilyLinkWhereInput,
    userId: string,
    side: 'organization' | 'family',
  ): Promise<void> {
    return this.database.$transaction(async (tx) => {
      const link = await tx.residentFamilyLink.findFirst({
        where,
        select: {
          id: true,
          familyId: true,
          recipients: { select: { tenantId: true } },
        },
      });
      if (!link) throw notFound();
      const now = new Date();
      const revoked = await tx.residentFamilyLink.updateMany({
        where: { id: link.id, status: 'active' },
        data: {
          status: 'revoked',
          revokedAt: now,
          revokedBy: userId,
          revokedSide: side,
          updatedAt: now,
        },
      });
      // Someone else was first; it is revoked either way, and audited once.
      if (revoked.count === 0) return;
      await auditLink(tx, {
        linkId: link.id,
        organizationTenantId: link.recipients.tenantId,
        familyId: link.familyId,
        actorUserId: userId,
        action: 'resident_link.revoked',
        metadata: { side },
      });
    });
  }
}
