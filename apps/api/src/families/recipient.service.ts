import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  Address,
  CreateRecipientRequest,
  LifecycleQuery,
  Recipient,
  RecipientPage,
  UpdateRecipientRequest,
} from '@fgos/contracts';
import type { Prisma, PrismaClient } from '@fgos/database';
import { type DeliveryMode, needsPostalAddress, type RecipientStatus } from '@fgos/domain';
import { EntitlementService } from '../billing/entitlement.service.js';
import { recordAudit } from '../common/audit.js';
import { DATABASE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { assertOpen, type FamilyAccess } from './family-member.service.js';
import { assertCurrent } from './family.service.js';

const fields = {
  id: true,
  displayName: true,
  postalName: true,
  addressLine1: true,
  addressLine2: true,
  postalCode: true,
  city: true,
  region: true,
  countryCode: true,
  email: true,
  preferredLocale: true,
  deliveryMode: true,
  status: true,
  updatedAt: true,
} as const;

type RecipientRow = Prisma.RecipientGetPayload<{ select: typeof fields }>;

function toAddress(row: RecipientRow): Address | null {
  if (!row.addressLine1) return null;
  return {
    line1: row.addressLine1,
    line2: row.addressLine2 ?? '',
    postalCode: row.postalCode ?? '',
    city: row.city ?? '',
    region: row.region ?? '',
    countryCode: row.countryCode,
  };
}

const toRecipient = (row: RecipientRow, familyId: string): Recipient => ({
  id: row.id,
  familyId,
  displayName: row.displayName,
  postalName: row.postalName,
  address: toAddress(row),
  email: row.email,
  locale: row.preferredLocale,
  deliveryMode: row.deliveryMode as DeliveryMode,
  status: row.status as RecipientStatus,
  updatedAt: row.updatedAt.toISOString(),
});

const addressColumns = (address: Address | null) => ({
  addressLine1: address?.line1 ?? null,
  addressLine2: address?.line2 || null,
  postalCode: address?.postalCode ?? null,
  city: address?.city ?? null,
  region: address?.region || null,
  ...(address && { countryCode: address.countryCode }),
});

@Injectable()
export class RecipientService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  async list(
    { familyId }: FamilyAccess,
    { cursor, limit, status }: LifecycleQuery,
  ): Promise<RecipientPage> {
    const rows = await this.database.recipient.findMany({
      where: {
        familyId,
        status: status ?? { not: 'archived' },
        ...(cursor && { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
      select: fields,
    });
    return toPage(rows, limit, (row) => toRecipient(row, familyId));
  }

  create(actor: FamilyAccess, request: CreateRecipientRequest): Promise<Recipient> {
    assertOpen(actor);
    const { familyId, tenantId } = actor;
    return this.database.$transaction(async (tx) => {
      await this.entitlements.assertRecipient(tx, familyId);
      const row = await tx.recipient.create({
        data: {
          tenantId,
          familyId,
          displayName: request.displayName,
          postalName: request.postalName || null,
          email: request.email,
          preferredLocale: request.locale,
          deliveryMode: request.deliveryMode,
          updatedAt: new Date(),
          ...addressColumns(request.address),
        },
        select: fields,
      });
      await this.audit(tx, actor, 'recipient.created', row.id, {
        deliveryMode: request.deliveryMode,
      });
      return toRecipient(row, familyId);
    });
  }

  async get({ familyId }: FamilyAccess, id: string): Promise<Recipient> {
    const row = await this.database.recipient.findFirst({
      where: { id, familyId },
      select: fields,
    });
    if (!row) throw new NotFoundException('Not found.');
    return toRecipient(row, familyId);
  }

  update(
    actor: FamilyAccess,
    id: string,
    { updatedAt, ...changes }: UpdateRecipientRequest,
  ): Promise<Recipient> {
    assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      const stored = await this.lock(tx, actor, id);
      assertCurrent(stored.updatedAt, updatedAt);
      const address = changes.address === undefined ? toAddress(stored) : changes.address;
      const mode = changes.deliveryMode ?? (stored.deliveryMode as DeliveryMode);
      if (needsPostalAddress(mode) && !address) {
        throw new BadRequestException('Invalid value for: address');
      }
      if (stored.status === 'archived' && changes.status && changes.status !== 'archived') {
        await this.entitlements.assertRecipient(tx, actor.familyId);
      }
      const row = await tx.recipient.update({
        where: { id },
        data: {
          ...(changes.displayName && { displayName: changes.displayName }),
          ...(changes.postalName !== undefined && { postalName: changes.postalName || null }),
          ...(changes.address !== undefined && addressColumns(changes.address)),
          ...(changes.email !== undefined && { email: changes.email }),
          ...(changes.locale && { preferredLocale: changes.locale }),
          ...(changes.status && { status: changes.status }),
          deliveryMode: mode,
          updatedAt: new Date(),
        },
        select: fields,
      });
      await this.audit(tx, actor, 'recipient.updated', id, {
        fields: Object.keys(changes).sort().join(','),
        ...(changes.status && { status: changes.status }),
      });
      return toRecipient(row, actor.familyId);
    });
  }

  /** Nothing is deleted: editions keep pointing to the person they were made for. */
  archive(actor: FamilyAccess, id: string): Promise<void> {
    assertOpen(actor);
    return this.database.$transaction(async (tx) => {
      const { status } = await this.lock(tx, actor, id);
      if (status === 'archived') return;
      await tx.recipient.update({
        where: { id },
        data: { status: 'archived', updatedAt: new Date() },
      });
      await this.audit(tx, actor, 'recipient.archived', id);
    });
  }

  private async lock(tx: Prisma.TransactionClient, { familyId }: FamilyAccess, id: string) {
    await tx.$queryRaw`SELECT 1 FROM recipients WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.recipient.findFirst({ where: { id, familyId }, select: fields });
    if (!row) throw new NotFoundException('Not found.');
    return row;
  }

  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: FamilyAccess,
    action: 'recipient.created' | 'recipient.updated' | 'recipient.archived',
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
