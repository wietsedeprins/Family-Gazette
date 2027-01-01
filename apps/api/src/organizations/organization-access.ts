import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, PrismaClient } from '@fgos/database';
import {
  hasSitePermission,
  managesOrganization,
  type SiteRole,
  type TenantRole,
} from '@fgos/domain';
import { isUuid } from '../common/uuid.js';
import { DATABASE } from '../infrastructure.js';

/** Who asks, and for which organization. Every id comes from the membership, not the request. */
export interface OrganizationAccess {
  userId: string;
  tenantId: string;
  organizationId: string;
  role: TenantRole;
  /** Owners and admins reach every site; everyone else only the sites in `siteRoles`. */
  manages: boolean;
  siteRoles: ReadonlyMap<string, SiteRole>;
}

export interface ResidentAccess extends OrganizationAccess {
  residentId: string;
  /** The role at the site where the resident lives. */
  siteRole: SiteRole;
}

export const notFound = () => new NotFoundException('Not found.');
export const forbidden = () => new ForbiddenException('Your role does not allow this.');

export function assertManages({ manages }: OrganizationAccess): void {
  if (!manages) throw forbidden();
}

/** The role at a site, or undefined when the site does not exist for this person. */
export function roleAt(access: OrganizationAccess, siteId: string): SiteRole | undefined {
  return access.manages ? 'site_manager' : access.siteRoles.get(siteId);
}

/** Limits a query on sites to the ones this person may see. */
export const visibleSites = ({ organizationId, manages, siteRoles }: OrganizationAccess) => ({
  organizationId,
  ...(!manages && { id: { in: [...siteRoles.keys()] } }),
});

/** The same limit for residents. An archived site keeps its residents visible. */
export const visibleResidents = ({ organizationId, manages, siteRoles }: OrganizationAccess) => ({
  organizationId,
  ...(!manages && { siteId: { in: [...siteRoles.keys()] } }),
});

/** Makes sure that this person may add residents here, and that the site is still open. */
export async function assertUsableSite(
  tx: Prisma.TransactionClient,
  access: OrganizationAccess,
  siteId: string,
): Promise<void> {
  const role = roleAt(access, siteId);
  if (!role) throw notFound();
  // Shared lock: the site cannot be archived while a resident moves in.
  await tx.$queryRaw`SELECT 1 FROM organization_sites WHERE id = ${siteId}::uuid FOR SHARE`;
  const site = await tx.organizationSite.findFirst({
    where: { id: siteId, organizationId: access.organizationId },
    select: { status: true },
  });
  if (!site) throw notFound();
  if (!hasSitePermission(role, 'residents:manage')) throw forbidden();
  if (site.status !== 'active') throw new ConflictException('This site is archived.');
}

@Injectable()
export class OrganizationAccessService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async forOrganization(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationAccess | undefined> {
    if (!isUuid(organizationId)) return undefined;
    return this.find(userId, { id: organizationId });
  }

  async forResident(userId: string, residentId: string): Promise<ResidentAccess | undefined> {
    if (!isUuid(residentId)) return undefined;
    const access = await this.find(userId, { recipients: { some: { id: residentId } } });
    if (!access) return undefined;
    const resident = await this.database.recipient.findFirst({
      where: { id: residentId, ...visibleResidents(access) },
      select: { siteId: true },
    });
    const siteRole = resident?.siteId ? roleAt(access, resident.siteId) : undefined;
    return siteRole && { ...access, residentId, siteRole };
  }

  private async find(
    userId: string,
    organization: Prisma.OrganizationWhereInput,
  ): Promise<OrganizationAccess | undefined> {
    const row = await this.database.tenantMembership.findFirst({
      where: {
        userId,
        status: 'active',
        tenants: { status: 'active', organizations: organization },
      },
      select: {
        tenantId: true,
        role: true,
        siteStaff: { select: { siteId: true, role: true } },
        tenants: { select: { organizations: { select: { id: true } } } },
      },
    });
    const organizationId = row?.tenants.organizations?.id;
    if (!row || !organizationId) return undefined;
    // The database's check constraints guarantee these two unions.
    const role = row.role as TenantRole;
    return {
      userId,
      tenantId: row.tenantId,
      organizationId,
      role,
      manages: managesOrganization(role),
      siteRoles: new Map(row.siteStaff.map((site) => [site.siteId, site.role as SiteRole])),
    };
  }
}
