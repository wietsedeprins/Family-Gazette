import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@fgos/database';
import { canManageBilling, type TenantRole } from '@fgos/domain';
import { isUuid } from '../common/uuid.js';
import { DATABASE } from '../infrastructure.js';

/** Who asks about the money of which family. Found in the database, never taken from a request. */
export interface BillingAccess {
  userId: string;
  familyId: string;
  tenantId: string;
  archived: boolean;
  canManage: boolean;
  /** A present costs the family nothing, so an admin of the family can unpack it too. */
  canRedeem: boolean;
}

/** An archived family can end what it has, and start nothing. */
export function assertNotArchived({ archived }: BillingAccess): void {
  if (archived) throw new ConflictException('This family is archived.');
}

@Injectable()
export class BillingAccessService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  /** Undefined for who is neither in the family nor in charge of its account. */
  async find(userId: string, familyId: string): Promise<BillingAccess | undefined> {
    if (!isUuid(familyId)) return undefined;
    const active = { where: { userId, status: 'active' }, select: { role: true } };
    const family = await this.database.family.findFirst({
      where: { id: familyId, tenants: { status: 'active' } },
      select: {
        tenantId: true,
        status: true,
        familyMembers: active,
        tenants: { select: { tenantMemberships: active } },
      },
    });
    if (!family) return undefined;
    const member = family.familyMembers[0];
    const account = family.tenants.tenantMemberships[0];
    // The database's check constraint guarantees this union.
    const canManage = account !== undefined && canManageBilling(account.role as TenantRole);
    if (!member && !canManage) return undefined;
    return {
      userId,
      familyId,
      tenantId: family.tenantId,
      archived: family.status === 'archived',
      canManage,
      canRedeem: canManage || member?.role === 'family_admin',
    };
  }
}
