import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateTenantRequest,
  PageQuery,
  Tenant,
  TenantPage,
  UpdateTenantRequest,
} from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import type { TenantRole, TenantType } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { createSlug } from '../common/slug.js';
import { insertFamily } from '../families/insert-family.js';
import { insertOrganization } from '../organizations/insert-organization.js';
import { DATABASE } from '../infrastructure.js';
import type { Membership } from './membership.service.js';
import { toPage } from './page.js';

const tenantFields = {
  id: true,
  name: true,
  tenantType: true,
  defaultLocale: true,
  externalAiEnabled: true,
} as const;

interface TenantRow {
  id: string;
  name: string;
  tenantType: string;
  defaultLocale: string;
  externalAiEnabled: boolean;
}

function toTenant(row: TenantRow, role: TenantRole): Tenant {
  const { id, name, defaultLocale, externalAiEnabled } = row;
  return { id, name, type: row.tenantType as TenantType, defaultLocale, externalAiEnabled, role };
}

@Injectable()
export class TenantService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  create(userId: string, { name, type, defaultLocale }: CreateTenantRequest): Promise<Tenant> {
    return this.database.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name,
          slug: createSlug(name),
          tenantType: type,
          defaultLocale,
          tenantMemberships: { create: { userId, role: 'owner' } },
        },
        select: tenantFields,
      });
      await recordAudit(tx, {
        tenantId: tenant.id,
        actorUserId: userId,
        action: 'tenant.created',
        resourceType: 'tenant',
        resourceId: tenant.id,
        metadata: { type },
      });
      // A family account starts with its first family; a care organization links existing ones.
      if (type === 'consumer') await insertFamily(tx, { tenantId: tenant.id, userId, name });
      else await insertOrganization(tx, { tenantId: tenant.id, userId, legalName: name });
      return toTenant(tenant, 'owner');
    });
  }

  async list(userId: string, query: PageQuery): Promise<TenantPage> {
    const rows = await this.database.tenantMembership.findMany({
      where: {
        userId,
        status: 'active',
        tenants: { status: 'active' },
        ...(query.cursor && { id: { gt: query.cursor } }),
      },
      orderBy: { id: 'asc' },
      take: query.limit + 1,
      select: { id: true, role: true, tenants: { select: tenantFields } },
    });
    return toPage(rows, query.limit, (row) => toTenant(row.tenants, row.role as TenantRole));
  }

  async get({ tenantId, role }: Membership): Promise<Tenant> {
    const tenant = await this.database.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: tenantFields,
    });
    return toTenant(tenant, role);
  }

  update(
    { tenantId, userId, role }: Membership,
    { externalAiEnabled }: UpdateTenantRequest,
  ): Promise<Tenant> {
    return this.database.$transaction(async (tx) => {
      const { count } = await tx.tenant.updateMany({
        where: { id: tenantId, externalAiEnabled: !externalAiEnabled },
        data: { externalAiEnabled, updatedAt: new Date() },
      });
      if (count > 0) {
        await recordAudit(tx, {
          tenantId,
          actorUserId: userId,
          action: 'tenant.external_ai_changed',
          resourceType: 'tenant',
          resourceId: tenantId,
          metadata: { to: externalAiEnabled ? 'on' : 'off' },
        });
      }
      const tenant = await tx.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: tenantFields,
      });
      return toTenant(tenant, role);
    });
  }
}
