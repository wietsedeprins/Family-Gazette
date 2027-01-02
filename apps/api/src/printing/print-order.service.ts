import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ApiEnv } from '@fgos/config';
import {
  addressSchema,
  type CreatePrintOrder,
  type PrintOptions,
  type PrintOrder,
  type PrintOrderPage,
  type PrintOrderQuery,
  type ShippingAddress,
  type UpdatePrintOrderRequest,
} from '@fgos/contracts';
import {
  changePrintOrder,
  lockPrintOrder,
  type Prisma,
  type PrismaClient,
  syncEditionStatus,
} from '@fgos/database';
import {
  canCancelPrintOrder,
  editionRights,
  type EditionStatus,
  type PrintOrderStatus,
  type PrintProviderCode,
  printReference,
  productionModeOf,
} from '@fgos/domain';
import { EntitlementService } from '../billing/entitlement.service.js';
import { recordAudit } from '../common/audit.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { assertOpen, type FamilyAccess } from '../families/family-member.service.js';
import { recipientsOf } from '../families/gazette-recipient.js';
import { DATABASE, ENV } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { orderFields, toPrintOrder } from './print-order.view.js';
import { PrintQueue } from './print-queue.js';

/** Every order costs paper and a stamp. */
const orderLimit = { name: 'print-order', max: 30, windowSeconds: 3_600 };
const maxRecipients = 200;

const recipientFields = {
  id: true,
  displayName: true,
  postalName: true,
  addressLine1: true,
  addressLine2: true,
  postalCode: true,
  city: true,
  region: true,
  countryCode: true,
  room: true,
  organizationSites: { select: { name: true, address: true } },
} satisfies Prisma.RecipientSelect;
type RecipientRow = Prisma.RecipientGetPayload<{ select: typeof recipientFields }>;

/** Someone in a care home gets the mail at the address of the home. */
function shippingAddress(row: RecipientRow): ShippingAddress | null {
  const site = row.organizationSites;
  const address = addressSchema.safeParse(
    site
      ? {
          ...(site.address as object),
          line2: [site.name, row.room && `kamer ${row.room}`].filter(Boolean).join(', '),
        }
      : {
          line1: row.addressLine1,
          line2: row.addressLine2 ?? '',
          postalCode: row.postalCode,
          city: row.city,
          region: row.region ?? '',
          countryCode: row.countryCode,
        },
  );
  return address.success ? { name: row.postalName ?? row.displayName, ...address.data } : null;
}

@Injectable()
export class PrintOrderService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(ENV) private readonly env: Pick<ApiEnv, 'PRINT_PROVIDER'>,
    @Inject(PrintQueue) private readonly queue: PrintQueue,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  async options(actor: FamilyAccess, editionId: string): Promise<PrintOptions> {
    await this.findEdition(this.database, actor, editionId);
    const recipients = await this.database.recipient.findMany({
      where: recipientsOf(actor),
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      take: maxRecipients,
      select: {
        ...recipientFields,
        printOrders: {
          where: { editionId, status: { notIn: ['delivered', 'cancelled'] } },
          select: { id: true },
        },
      },
    });
    return {
      recipients: recipients.map((row) => ({
        id: row.id,
        displayName: row.displayName,
        address: shippingAddress(row),
        openOrderId: row.printOrders[0]?.id ?? null,
      })),
    };
  }

  /** The same key with the same wishes gives the same order, however often it is asked. */
  async create(
    actor: FamilyAccess,
    editionId: string,
    key: string,
    { copies, notify, ...wishes }: CreatePrintOrder,
  ): Promise<PrintOrder> {
    assertOpen(actor);
    await this.limiter.consume(orderLimit, actor.userId);
    const idempotencyKey = `${editionId}/${key}`;
    const { id, created } = await this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM editions WHERE id = ${editionId}::uuid FOR UPDATE`;
      const edition = await this.findEdition(tx, actor, editionId);
      const recipientId = wishes.recipientId ?? edition.recipientId;
      const earlier = await tx.printOrder.findUnique({ where: { idempotencyKey } });
      if (earlier) {
        const same =
          earlier.recipientId === recipientId &&
          earlier.copies === copies &&
          earlier.orderedBy === actor.userId;
        if (!same) throw new ConflictException('This key was used for another order.');
        return { id: earlier.id, created: false };
      }
      const right = editionRights(actor.role, {
        status: edition.status as EditionStatus,
        approved: true,
      });
      if (!right.canPrint || edition._count.generatedDocuments === 0) {
        throw new ConflictException('This edition cannot be printed in its current state.');
      }
      const recipient = await tx.recipient.findFirst({
        where: { AND: [{ id: recipientId }, recipientsOf(actor)] },
        select: recipientFields,
      });
      if (!recipient) throw new NotFoundException('Not found.');
      const address = shippingAddress(recipient);
      if (!address) throw new ConflictException('This recipient has no postal address yet.');
      const open = await tx.printOrder.count({
        where: { editionId, recipientId, status: { notIn: ['delivered', 'cancelled'] } },
      });
      if (open > 0) throw new ConflictException('A copy for this recipient is already on its way.');
      await this.entitlements.assertPrint(tx, actor.familyId, copies);
      const provider = this.env.PRINT_PROVIDER;
      const order = await tx.printOrder.create({
        data: {
          editionId,
          recipientId,
          orderedBy: actor.userId,
          copies,
          notify,
          provider,
          productionMode: productionModeOf(provider),
          idempotencyKey,
          shippingAddressSnapshot: address,
        },
        select: { id: true },
      });
      await syncEditionStatus(tx, editionId);
      await this.audit(tx, actor, 'print_order.created', order.id, { copies: String(copies) });
      return { id: order.id, created: true };
    });
    // Without a queue the worker finds the order by itself, a few minutes later.
    if (created) await this.queue.submit(id, 1).catch(() => undefined);
    return this.get(actor, id);
  }

  async list(
    actor: FamilyAccess,
    { cursor, limit, editionId, recipientId }: PrintOrderQuery,
  ): Promise<PrintOrderPage> {
    const editions = { familyId: actor.familyId };
    const after = cursor
      ? await this.database.printOrder.findFirst({
          where: { id: cursor, editions },
          select: { number: true },
        })
      : undefined;
    if (after === null) throw new BadRequestException('Invalid value for: cursor');
    const rows = await this.database.printOrder.findMany({
      where: {
        editions,
        ...(editionId && { editionId }),
        ...(recipientId && { recipientId }),
        ...(after && { number: { lt: after.number } }),
      },
      orderBy: { number: 'desc' },
      take: limit + 1,
      include: orderFields,
    });
    return toPage(rows, limit, (row) => toPrintOrder(actor, row));
  }

  async get(actor: FamilyAccess, id: string): Promise<PrintOrder> {
    const row = await this.database.printOrder.findFirst({
      where: { id, editions: { familyId: actor.familyId } },
      include: orderFields,
    });
    if (!row) throw new NotFoundException('Not found.');
    return toPrintOrder(actor, row);
  }

  /** Only who ordered gets mail, so only they can turn it off and on. */
  async update(
    actor: FamilyAccess,
    id: string,
    { notify }: UpdatePrintOrderRequest,
  ): Promise<PrintOrder> {
    const order = await this.get(actor, id);
    if (order.notify === null) throw new ConflictException('Somebody else ordered this.');
    await this.database.printOrder.update({ where: { id }, data: { notify } });
    return { ...order, notify };
  }

  async cancel(actor: FamilyAccess, id: string): Promise<PrintOrder> {
    assertOpen(actor);
    const unsure = await this.database.$transaction(async (tx) => {
      const order = await lockPrintOrder(tx, id);
      if (!order) throw new NotFoundException('Not found.');
      if (order.status === 'cancelled') return undefined;
      const provider = order.provider as PrintProviderCode;
      if (!canCancelPrintOrder(order.status as PrintOrderStatus, productionModeOf(provider))) {
        throw new ConflictException('It is too late to cancel this order.');
      }
      await changePrintOrder(tx, order, { status: 'cancelled', failure: null });
      await this.audit(tx, actor, 'print_order.cancelled', id);
      const { submission, providerOrderId } = order;
      const reference = printReference(id, submission);
      // It did not answer, and may have the order all the same.
      return order.failure === 'unavailable' ? { provider, reference, providerOrderId } : undefined;
    });
    if (unsure) await this.queue.cancel(unsure).catch(() => undefined);
    return this.get(actor, id);
  }

  private async findEdition(
    database: Prisma.TransactionClient,
    { familyId }: FamilyAccess,
    id: string,
  ) {
    const edition = await database.edition.findFirst({
      where: { id, familyId },
      select: {
        status: true,
        recipientId: true,
        _count: { select: { generatedDocuments: { where: { documentType: 'print_pdf' } } } },
      },
    });
    if (!edition) throw new NotFoundException('Not found.');
    return edition;
  }

  private audit(
    tx: Prisma.TransactionClient,
    { tenantId, userId }: FamilyAccess,
    action: 'print_order.created' | 'print_order.cancelled',
    resourceId: string,
    metadata?: Record<string, string>,
  ): Promise<void> {
    return recordAudit(tx, {
      tenantId,
      actorUserId: userId,
      action,
      resourceType: 'print_order',
      resourceId,
      ...(metadata && { metadata }),
    });
  }
}
