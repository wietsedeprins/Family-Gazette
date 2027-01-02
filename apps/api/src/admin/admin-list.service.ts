import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type {
  AdminAccount,
  AdminAccountPage,
  AdminEditionPage,
  AdminFamilyPage,
  AdminPersonPage,
  AdminQuery,
  AdminSubscriptionPage,
  AuditLogPage,
  AuditLogQuery,
} from '@fgos/contracts';
import type { PrismaClient } from '@fgos/database';
import { isUuid } from '../common/uuid.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import {
  editionFields,
  familyFields,
  personFields,
  subscriptionFields,
  toAdminEdition,
  toAdminFamily,
  toAdminPerson,
  toAdminSubscription,
} from './admin.view.js';

const newestFirst = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
const contains = (q: string) => ({ contains: q, mode: 'insensitive' as const });

/** Not a status of a person: whoever asked to have the account deleted. */
const LEAVING = 'leaving';

@Injectable()
export class AdminListService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async people({ q, status, ...query }: AdminQuery): Promise<AdminPersonPage> {
    const { user } = this.database;
    const rows = await user.findMany({
      where: {
        AND: [
          await this.after(query.cursor, (id) =>
            user.findUnique({ where: { id }, select: { id: true, createdAt: true } }),
          ),
          status === LEAVING
            ? { dataRequests: { some: { kind: 'deletion', status: 'scheduled' } } }
            : status
              ? { status }
              : {},
          // Part of an address finds nobody, or the hidden part could be guessed sign by sign.
          q
            ? isUuid(q)
              ? { id: q }
              : q.includes('@')
                ? { email: q }
                : { displayName: contains(q) }
            : {},
        ],
      },
      orderBy: newestFirst,
      take: query.limit + 1,
      select: personFields,
    });
    return toPage(rows, query.limit, toAdminPerson);
  }

  async accounts({ q, status, ...query }: AdminQuery): Promise<AdminAccountPage> {
    const { tenant } = this.database;
    const rows = await tenant.findMany({
      where: {
        AND: [
          await this.after(query.cursor, (id) =>
            tenant.findUnique({ where: { id }, select: { id: true, createdAt: true } }),
          ),
          status ? { status } : {},
          q ? (isUuid(q) ? { id: q } : { name: contains(q) }) : {},
        ],
      },
      orderBy: newestFirst,
      take: query.limit + 1,
      select: {
        id: true,
        name: true,
        tenantType: true,
        status: true,
        createdAt: true,
        _count: {
          select: { tenantMemberships: { where: { status: 'active' } }, families: true },
        },
      },
    });
    return toPage(rows, query.limit, (row) => ({
      id: row.id,
      name: row.name,
      // The database's check constraints guarantee these two unions.
      type: row.tenantType as AdminAccount['type'],
      status: row.status as AdminAccount['status'],
      members: row._count.tenantMemberships,
      families: row._count.families,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async families({ q, status, ...query }: AdminQuery): Promise<AdminFamilyPage> {
    const { family } = this.database;
    const rows = await family.findMany({
      where: {
        AND: [
          await this.after(query.cursor, (id) =>
            family.findUnique({ where: { id }, select: { id: true, createdAt: true } }),
          ),
          status ? { status } : {},
          this.familyWith(q),
        ],
      },
      orderBy: newestFirst,
      take: query.limit + 1,
      select: familyFields,
    });
    return toPage(rows, query.limit, toAdminFamily);
  }

  async editions({ q, status, ...query }: AdminQuery): Promise<AdminEditionPage> {
    const { edition } = this.database;
    const rows = await edition.findMany({
      where: {
        AND: [
          await this.after(query.cursor, (id) =>
            edition.findUnique({ where: { id }, select: { id: true, createdAt: true } }),
          ),
          status ? { status } : {},
          q ? { OR: [...(isUuid(q) ? [{ id: q }] : []), { families: this.familyWith(q) }] } : {},
        ],
      },
      orderBy: newestFirst,
      take: query.limit + 1,
      select: editionFields,
    });
    return toPage(rows, query.limit, toAdminEdition);
  }

  async subscriptions({ q, status, ...query }: AdminQuery): Promise<AdminSubscriptionPage> {
    const { subscription } = this.database;
    const rows = await subscription.findMany({
      where: {
        AND: [
          await this.after(query.cursor, (id) =>
            subscription.findUnique({ where: { id }, select: { id: true, createdAt: true } }),
          ),
          status ? { status } : {},
          q ? { OR: [...(isUuid(q) ? [{ id: q }] : []), { families: this.familyWith(q) }] } : {},
        ],
      },
      orderBy: newestFirst,
      take: query.limit + 1,
      select: subscriptionFields,
    });
    return toPage(rows, query.limit, toAdminSubscription);
  }

  async auditLogs(query: AuditLogQuery): Promise<AuditLogPage> {
    const { action, tenantId, actorId, cursor, limit } = query;
    const rows = await this.database.auditLog.findMany({
      where: {
        ...(cursor && { id: { lt: BigInt(cursor) } }),
        ...(action && { action: action.includes('.') ? action : { startsWith: `${action}.` } }),
        ...(tenantId && { tenantId }),
        ...(actorId && { actorUserId: actorId }),
      },
      orderBy: { id: 'desc' },
      take: limit + 1,
      include: {
        users: { select: { displayName: true } },
        tenants: { select: { name: true } },
      },
    });
    return toPage(
      rows.map((row) => ({ ...row, id: String(row.id) })),
      limit,
      (row) => ({
        id: row.id,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        actorName: row.users?.displayName ?? null,
        accountName: row.tenants?.name ?? null,
        // Only recordAudit and the worker write here, and both take words only.
        metadata: row.metadata as Record<string, string>,
        createdAt: row.createdAt.toISOString(),
      }),
    );
  }

  private familyWith(q: string | undefined) {
    if (!q) return {};
    return isUuid(q) ? { id: q } : { name: contains(q) };
  }

  /** Everything older than the last row of the page before. */
  private async after(
    cursor: string | undefined,
    find: (id: string) => Promise<{ id: string; createdAt: Date } | null>,
  ) {
    if (!cursor) return {};
    const last = await find(cursor);
    if (!last) throw new BadRequestException('Invalid value for: cursor');
    const { id, createdAt } = last;
    return { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] };
  }
}
