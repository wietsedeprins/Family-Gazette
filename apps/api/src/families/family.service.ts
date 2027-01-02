import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateFamilyRequest,
  Family,
  FamilyPage,
  LifecycleQuery,
  UpdateFamilyRequest,
} from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import { canCreateFamily, type FamilyRole, type FamilyStatus } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { DATABASE } from '../infrastructure.js';
import { MembershipService } from '../tenancy/membership.service.js';
import { toPage } from '../tenancy/page.js';
import { assertOpen, type FamilyAccess, lockFamily } from './family-member.service.js';
import { insertFamily } from './insert-family.js';

interface FamilyRow {
  id: string;
  tenantId: string;
  name: string;
  timezone: string;
  closingDay: number | null;
  createdAt: Date;
  status: string;
  updatedAt: Date;
}

function toFamily(row: FamilyRow, role: FamilyRole): Family {
  const { id, tenantId, name, timezone, closingDay } = row;
  const status = row.status as FamilyStatus;
  const [createdAt, updatedAt] = [row.createdAt.toISOString(), row.updatedAt.toISOString()];
  return { id, tenantId, name, timezone, closingDay, status, createdAt, updatedAt, role };
}

/** Refuses an edit that started from an older version than the stored one. */
export function assertCurrent(stored: Date, seen: string): void {
  if (stored.getTime() !== new Date(seen).getTime()) {
    throw new ConflictException('Someone else changed this in the meantime. Load it again.');
  }
}

@Injectable()
export class FamilyService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(MembershipService) private readonly memberships: MembershipService,
  ) {}

  async create(userId: string, { tenantId, name, timezone }: CreateFamilyRequest): Promise<Family> {
    const membership = await this.memberships.find(userId, tenantId);
    if (!membership) throw new NotFoundException('Not found.');
    if (!canCreateFamily(membership.role)) {
      throw new ForbiddenException('Your role does not allow this.');
    }
    if (membership.tenantType !== 'consumer') {
      throw new BadRequestException('A family belongs to a family account.');
    }
    return this.database.$transaction(async (tx) =>
      toFamily(await insertFamily(tx, { tenantId, userId, name, timezone }), 'family_admin'),
    );
  }

  async list(userId: string, { cursor, limit, status }: LifecycleQuery): Promise<FamilyPage> {
    const rows = await this.database.familyMember.findMany({
      where: {
        userId,
        status: 'active',
        families: { tenants: { status: 'active' }, status: status ?? { not: 'archived' } },
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
      select: { id: true, role: true, families: true },
    });
    return toPage(rows, limit, (row) => toFamily(row.families, row.role as FamilyRole));
  }

  async get({ familyId, role }: FamilyAccess): Promise<Family> {
    const row = await this.database.family.findUniqueOrThrow({ where: { id: familyId } });
    return toFamily(row, role);
  }

  update(actor: FamilyAccess, { updatedAt, ...changes }: UpdateFamilyRequest): Promise<Family> {
    if (!changes.status) assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      await lockFamily(tx, actor.familyId);
      const where = { id: actor.familyId };
      const stored = await tx.family.findUniqueOrThrow({ where });
      assertCurrent(stored.updatedAt, updatedAt);
      const row = await tx.family.update({
        where,
        data: {
          ...(changes.name && { name: changes.name }),
          ...(changes.timezone && { timezone: changes.timezone }),
          ...(changes.closingDay !== undefined && { closingDay: changes.closingDay }),
          ...(changes.status && { status: changes.status }),
          updatedAt: new Date(),
        },
      });
      await recordAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'family.updated',
        resourceType: 'family',
        resourceId: actor.familyId,
        metadata: {
          fields: Object.keys(changes).sort().join(','),
          ...(changes.status && { status: changes.status }),
        },
      });
      return toFamily(row, actor.role);
    });
  }
}
