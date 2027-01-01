import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import type {
  CreateResidentRequest,
  Resident,
  ResidentPage,
  ResidentQuery,
  UpdateResidentRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import type { ConsentGiver, DeliveryMode, RecipientStatus } from '@fgos/domain';
import { recordAudit } from '../common/audit.js';
import { assertCurrent } from '../families/family.service.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { endAllLinks, lockResident } from './family-link.js';
import {
  assertUsableSite,
  notFound,
  type OrganizationAccess,
  type ResidentAccess,
  roleAt,
  visibleResidents,
} from './organization-access.js';

/** `expiresAt` does not matter here: an expired invitation still waits for someone to act. */
const openInvitation = { acceptedAt: null, declinedAt: null, revokedAt: null } as const;

const fields = {
  id: true,
  organizationId: true,
  siteId: true,
  displayName: true,
  room: true,
  preferredLocale: true,
  deliveryMode: true,
  status: true,
  consentGivenBy: true,
  consentRecordedAt: true,
  updatedAt: true,
  consentRecorder: { select: { displayName: true } },
  organizationSites: { select: { name: true } },
  _count: {
    select: {
      residentFamilyLinks: { where: { status: 'active' } },
      residentLinkInvitations: { where: openInvitation },
    },
  },
} as const;

type ResidentRow = Prisma.RecipientGetPayload<{ select: typeof fields }>;

function toResident(row: ResidentRow, access: OrganizationAccess): Resident {
  const { organizationId, siteId, organizationSites, consentRecordedAt, consentRecorder } = row;
  const role = siteId ? roleAt(access, siteId) : undefined;
  // The database refuses a resident without these; this only tells the compiler.
  if (!organizationId || !siteId || !organizationSites || !consentRecordedAt || !role) {
    throw notFound();
  }
  return {
    id: row.id,
    organizationId,
    siteId,
    siteName: organizationSites.name,
    displayName: row.displayName,
    room: row.room,
    locale: row.preferredLocale,
    deliveryMode: row.deliveryMode as DeliveryMode,
    status: row.status as RecipientStatus,
    consent: {
      givenBy: row.consentGivenBy as ConsentGiver,
      recordedAt: consentRecordedAt.toISOString(),
      recordedByName: consentRecorder?.displayName ?? '',
    },
    linkedFamilyCount: row._count.residentFamilyLinks,
    openInvitationCount: row._count.residentLinkInvitations,
    updatedAt: row.updatedAt.toISOString(),
    role,
  };
}

@Injectable()
export class ResidentService {
  constructor(@Inject(DATABASE) private readonly database: PrismaClient) {}

  async list(
    access: OrganizationAccess,
    { cursor, limit, siteId, status }: ResidentQuery,
  ): Promise<ResidentPage> {
    const rows = await this.database.recipient.findMany({
      where: {
        AND: [visibleResidents(access), siteId ? { siteId } : {}],
        status: status ?? { not: 'archived' },
      },
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      take: limit + 1,
      select: fields,
    });
    return toPage(rows, limit, (row) => toResident(row, access));
  }

  create(actor: OrganizationAccess, request: CreateResidentRequest): Promise<Resident> {
    return this.database.$transaction(async (tx) => {
      await assertUsableSite(tx, actor, request.siteId);
      const now = new Date();
      const row = await tx.recipient.create({
        data: {
          tenantId: actor.tenantId,
          organizationId: actor.organizationId,
          siteId: request.siteId,
          displayName: request.displayName,
          room: request.room || null,
          preferredLocale: request.locale,
          deliveryMode: request.deliveryMode,
          consentGivenBy: request.consentGivenBy,
          consentRecordedAt: now,
          consentRecordedBy: actor.userId,
          updatedAt: now,
        },
        select: fields,
      });
      await this.audit(tx, actor, 'resident.created', row.id, {
        siteId: request.siteId,
        consentGivenBy: request.consentGivenBy,
      });
      return toResident(row, actor);
    });
  }

  async get(access: ResidentAccess): Promise<Resident> {
    const where = { id: access.residentId, ...visibleResidents(access) };
    const row = await this.database.recipient.findFirst({ where, select: fields });
    if (!row) throw notFound();
    return toResident(row, access);
  }

  update(
    actor: ResidentAccess,
    { updatedAt, ...changes }: UpdateResidentRequest,
  ): Promise<Resident> {
    const { residentId: id } = actor;
    return this.database.$transaction(async (tx) => {
      const stored = await lockResident(tx, actor);
      assertCurrent(stored.updatedAt, updatedAt);
      const { siteId, displayName, room, locale, deliveryMode, status, consentGivenBy } = changes;
      if (stored.status === 'archived') {
        if (!status) throw new ConflictException('This resident is archived.');
        if (!consentGivenBy) throw new BadRequestException('Invalid value for: consentGivenBy');
      }
      const destination = siteId ?? stored.siteId;
      // Also when an archived resident comes back to a site that closed in the meantime.
      if (destination !== stored.siteId || stored.status === 'archived') {
        await assertUsableSite(tx, actor, destination);
      }
      const now = new Date();
      const row = await tx.recipient.update({
        where: { id },
        data: {
          siteId: destination,
          ...(displayName && { displayName }),
          ...(room !== undefined && { room: room || null }),
          ...(locale && { preferredLocale: locale }),
          ...(deliveryMode && { deliveryMode }),
          ...(status && { status }),
          ...(consentGivenBy && {
            consentGivenBy,
            consentRecordedAt: now,
            consentRecordedBy: actor.userId,
          }),
          updatedAt: now,
        },
        select: fields,
      });
      await this.audit(tx, actor, 'resident.updated', id, {
        fields: Object.keys(changes).sort().join(','),
        ...(destination !== stored.siteId && { fromSite: stored.siteId, toSite: destination }),
        ...(status && { status }),
        ...(consentGivenBy && { consentGivenBy }),
      });
      return toResident(row, actor);
    });
  }

  /** Ends every link and invitation too: nobody writes for someone who left. */
  archive(actor: ResidentAccess): Promise<void> {
    const { residentId: id } = actor;
    return this.database.$transaction(async (tx) => {
      const { status } = await lockResident(tx, actor);
      if (status === 'archived') return;
      const now = new Date();
      await tx.recipient.update({ where: { id }, data: { status: 'archived', updatedAt: now } });
      await endAllLinks(tx, actor, now);
      await this.audit(tx, actor, 'resident.archived', id);
    });
  }

  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: OrganizationAccess,
    action: 'resident.created' | 'resident.updated' | 'resident.archived',
    resourceId: string,
    metadata: Record<string, string> = {},
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'recipient',
      resourceId,
      metadata,
    });
  }
}
