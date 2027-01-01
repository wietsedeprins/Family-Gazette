import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PageQuery, TenantMember, TenantMemberPage } from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import {
  canManageRole,
  isRoleAvailable,
  managesOrganization,
  type TenantRole,
  type TenantType,
} from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { isUuid } from '../common/uuid.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from './page.js';

export interface Membership {
  userId: string;
  tenantId: string;
  tenantType: TenantType;
  role: TenantRole;
}

/** Throws unless the actor may give this role to someone in the actor's tenant. */
export function assertAssignable(actor: Membership, role: TenantRole): void {
  if (!canManageRole(actor.role, role)) {
    throw new ForbiddenException('Your role does not allow this.');
  }
  if (!isRoleAvailable(role, actor.tenantType)) {
    throw new BadRequestException('This role does not exist in a family account.');
  }
}

@Injectable()
export class MembershipService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async find(userId: string, tenantId: string): Promise<Membership | undefined> {
    if (!isUuid(tenantId)) return undefined;
    const row = await this.database.tenantMembership.findFirst({
      where: { userId, tenantId, status: 'active', tenants: { status: 'active' } },
      select: { role: true, tenants: { select: { tenantType: true } } },
    });
    // The database's check constraints guarantee these two unions.
    return row
      ? {
          userId,
          tenantId,
          role: row.role as TenantRole,
          tenantType: row.tenants.tenantType as TenantType,
        }
      : undefined;
  }

  async list({ tenantId }: Membership, query: PageQuery): Promise<TenantMemberPage> {
    const rows = await this.database.tenantMembership.findMany({
      where: { tenantId, status: 'active', ...(query.cursor && { id: { gt: query.cursor } }) },
      orderBy: { id: 'asc' },
      take: query.limit + 1,
      select: { id: true, userId: true, role: true, users: { select: { displayName: true } } },
    });
    return toPage(rows, query.limit, toMember);
  }

  async changeRole(actor: Membership, memberId: string, role: TenantRole): Promise<TenantMember> {
    if (!isUuid(memberId)) throw new NotFoundException('Not found.');
    return this.database.$transaction(async (tx) => {
      // Locking the tenant makes role changes wait for each other, so the last two owners
      // cannot both step down at the same moment.
      await tx.$queryRaw`SELECT 1 FROM tenants WHERE id = ${actor.tenantId}::uuid FOR UPDATE`;
      const member = await tx.tenantMembership.findFirst({
        where: { id: memberId, tenantId: actor.tenantId, status: 'active' },
        select: { role: true },
      });
      if (!member) throw new NotFoundException('Not found.');
      const previous = member.role as TenantRole;
      assertAssignable(actor, role);
      if (!canManageRole(actor.role, previous)) {
        throw new ForbiddenException('Your role does not allow this.');
      }
      if (previous === 'owner' && role !== 'owner') {
        const owners = await tx.tenantMembership.count({
          where: { tenantId: actor.tenantId, role: 'owner', status: 'active' },
        });
        if (owners === 1) throw new ConflictException('An account needs at least one owner.');
      }
      const updated = await tx.tenantMembership.update({
        where: { id: memberId },
        data: { role },
        select: { id: true, userId: true, role: true, users: { select: { displayName: true } } },
      });
      // They reach every site now; an old assignment must not come back with a later change.
      if (managesOrganization(role)) {
        await tx.siteStaff.deleteMany({ where: { membershipId: memberId } });
      }
      if (previous !== role) {
        await recordAudit(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'membership.role_changed',
          resourceType: 'membership',
          resourceId: memberId,
          metadata: { from: previous, to: role },
        });
      }
      return toMember(updated);
    });
  }
}

function toMember(row: {
  id: string;
  userId: string;
  role: string;
  users: { displayName: string };
}): TenantMember {
  return {
    id: row.id,
    userId: row.userId,
    displayName: row.users.displayName,
    role: row.role as TenantRole,
  };
}
