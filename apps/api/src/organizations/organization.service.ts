import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type {
  Address,
  CreateOrganizationRequest,
  CreateSiteRequest,
  Organization,
  OrganizationPage,
  PageQuery,
  Site,
  SitePage,
  SiteQuery,
  UpdateOrganizationRequest,
  UpdateSiteRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { managesOrganization, type SiteStatus, type TenantRole } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { createSlug } from '../common/slug.js';
import { isUuid } from '../common/uuid.js';
import { assertCurrent } from '../families/family.service.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { insertOrganization } from './insert-organization.js';
import { notFound, type OrganizationAccess, roleAt, visibleSites } from './organization-access.js';

interface OrganizationRow {
  id: string;
  tenantId: string;
  legalName: string;
  registrationNumber: string | null;
  billingEmail: string | null;
  updatedAt: Date;
}

function toOrganization(row: OrganizationRow, role: TenantRole): Organization {
  const manages = managesOrganization(role);
  return {
    id: row.id,
    tenantId: row.tenantId,
    legalName: row.legalName,
    registrationNumber: manages ? row.registrationNumber : null,
    billingEmail: manages ? row.billingEmail : null,
    updatedAt: row.updatedAt.toISOString(),
    role,
  };
}

const withCount = {
  _count: { select: { recipients: { where: { status: { not: 'archived' } } } } },
} as const;
type SiteRow = Prisma.OrganizationSiteGetPayload<{ include: typeof withCount }>;

const emptyAddress: Address = {
  line1: '',
  line2: '',
  postalCode: '',
  city: '',
  region: '',
  countryCode: 'BE',
};

const toSite = (row: SiteRow, access: OrganizationAccess): Site => ({
  id: row.id,
  organizationId: row.organizationId,
  name: row.name,
  address: { ...emptyAddress, ...(row.address as Partial<Address>) },
  status: row.status as SiteStatus,
  residentCount: row._count.recipients,
  updatedAt: row.updatedAt.toISOString(),
  role: roleAt(access, row.id) ?? 'site_staff',
});

@Injectable()
export class OrganizationService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  create(userId: string, request: CreateOrganizationRequest): Promise<Organization> {
    const { defaultLocale, ...profile } = request;
    return this.database.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: profile.legalName,
          slug: createSlug(profile.legalName),
          tenantType: 'care_organization',
          defaultLocale,
          tenantMemberships: { create: { userId, role: 'owner' } },
        },
      });
      await recordAudit(tx, {
        tenantId: tenant.id,
        actorUserId: userId,
        action: 'tenant.created',
        resourceType: 'tenant',
        resourceId: tenant.id,
        metadata: { type: 'care_organization' },
      });
      const row = await insertOrganization(tx, { tenantId: tenant.id, userId, ...profile });
      return toOrganization(row, 'owner');
    });
  }

  async list(userId: string, { cursor, limit }: PageQuery): Promise<OrganizationPage> {
    const rows = await this.database.tenantMembership.findMany({
      where: {
        userId,
        status: 'active',
        tenants: { status: 'active', organizations: { isNot: null } },
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
      select: { id: true, role: true, tenants: { select: { organizations: true } } },
    });
    return toPage(rows, limit, ({ role, tenants }) => {
      if (!tenants.organizations) throw notFound();
      return toOrganization(tenants.organizations, role as TenantRole);
    });
  }

  async get({ organizationId, role }: OrganizationAccess): Promise<Organization> {
    const where = { id: organizationId };
    return toOrganization(await this.database.organization.findUniqueOrThrow({ where }), role);
  }

  update(
    actor: OrganizationAccess,
    { updatedAt, ...changes }: UpdateOrganizationRequest,
  ): Promise<Organization> {
    const { organizationId: id, tenantId } = actor;
    return this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM organizations WHERE id = ${id}::uuid FOR UPDATE`;
      const stored = await tx.organization.findUniqueOrThrow({ where: { id } });
      assertCurrent(stored.updatedAt, updatedAt);
      const { legalName, registrationNumber, billingEmail } = changes;
      const row = await tx.organization.update({
        where: { id },
        data: {
          ...(legalName && { legalName }),
          ...(registrationNumber !== undefined && { registrationNumber }),
          ...(billingEmail !== undefined && { billingEmail }),
          updatedAt: new Date(),
        },
      });
      // The account carries the same name, in lists and in e-mails.
      if (legalName) {
        await tx.tenant.update({ where: { id: tenantId }, data: { name: legalName } });
      }
      await recordAudit(tx, {
        tenantId,
        actorUserId: actor.userId,
        action: 'organization.updated',
        resourceType: 'organization',
        resourceId: id,
        metadata: { fields: Object.keys(changes).sort().join(',') },
      });
      return toOrganization(row, actor.role);
    });
  }

  async listSites(
    access: OrganizationAccess,
    { cursor, limit, status }: SiteQuery,
  ): Promise<SitePage> {
    const rows = await this.database.organizationSite.findMany({
      where: {
        AND: [visibleSites(access), { status: status ?? 'active' }],
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
      include: withCount,
    });
    return toPage(rows, limit, (row) => toSite(row, access));
  }

  createSite(actor: OrganizationAccess, { name, address }: CreateSiteRequest): Promise<Site> {
    return this.database.$transaction(async (tx) => {
      const row = await tx.organizationSite.create({
        data: { organizationId: actor.organizationId, name, address, updatedAt: new Date() },
        include: withCount,
      });
      await this.auditSite(tx, actor, 'site.created', row.id);
      return toSite(row, actor);
    });
  }

  updateSite(
    actor: OrganizationAccess,
    id: string,
    { updatedAt, ...changes }: UpdateSiteRequest,
  ): Promise<Site> {
    if (!isUuid(id)) throw notFound();
    const { name, address, status } = changes;
    return this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM organization_sites WHERE id = ${id}::uuid FOR UPDATE`;
      const stored = await tx.organizationSite.findFirst({
        where: { id, organizationId: actor.organizationId },
        include: withCount,
      });
      if (!stored) throw notFound();
      assertCurrent(stored.updatedAt, updatedAt);
      if (status === 'archived' && stored._count.recipients > 0) {
        throw new ConflictException('Residents still live here. Move or archive them first.');
      }
      const row = await tx.organizationSite.update({
        where: { id },
        data: {
          ...(name && { name }),
          ...(address && { address }),
          ...(status && { status }),
          updatedAt: new Date(),
        },
        include: withCount,
      });
      await this.auditSite(tx, actor, 'site.updated', id, {
        fields: Object.keys(changes).sort().join(','),
        ...(status && { status }),
      });
      return toSite(row, actor);
    });
  }

  private auditSite(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: OrganizationAccess,
    action: 'site.created' | 'site.updated',
    resourceId: string,
    metadata: Record<string, string> = {},
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'site',
      resourceId,
      metadata,
    });
  }
}
