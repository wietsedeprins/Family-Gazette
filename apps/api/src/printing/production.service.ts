import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  PrintPackage,
  ProductionGroup,
  ProductionOrder,
  ProductionPage,
  ProductionQuery,
  ReportProgressRequest,
} from '@fgos/contracts';
import {
  advancePrintOrder,
  changePrintOrder,
  failPrintOrder,
  isUniqueViolation,
  lockPrintOrder,
  type Prisma,
  type PrintOrderRow,
  type PrismaClient,
} from '@fgos/database';
import {
  type CancelPrintJob,
  type PrintOrderStatus,
  type PrintProviderCode,
  printReference,
  productionModeOf,
  readPrintReference,
} from '@fgos/domain';
import type { ObjectStorage, PrintEvent, PrintProviders } from '@fgos/integrations';
import { recordAudit } from '../common/audit.js';
import { DATABASE, PRINTERS, STORAGE } from '../infrastructure.js';
import { toPage } from '../tenancy/page.js';
import { canMove, productionFields, toProductionOrder } from './print-order.view.js';
import { PrintQueue } from './print-queue.js';

const groups: Record<ProductionGroup, PrintOrderStatus[]> = {
  to_print: ['queued', 'submitted'],
  printing: ['printing'],
  printed: ['printed'],
  shipped: ['shipped'],
  delivered: ['delivered'],
  failed: ['failed'],
};

type Action =
  | 'print_order.progressed'
  | 'print_order.retried'
  | 'print_order.moved'
  | 'print_order.package_opened';

/** The board of the printing house, and what printers outside tell. */
@Injectable()
export class ProductionService {
  constructor(
    @Inject(DATABASE) private readonly database: PrismaClient,
    @Inject(STORAGE) private readonly storage: ObjectStorage,
    @Inject(PRINTERS) private readonly printers: PrintProviders,
    @Inject(PrintQueue) private readonly queue: PrintQueue,
  ) {}

  async list({ cursor, limit, group, provider }: ProductionQuery): Promise<ProductionPage> {
    const after = cursor
      ? await this.database.printOrder.findUnique({
          where: { id: cursor },
          select: { number: true },
        })
      : undefined;
    if (after === null) throw new BadRequestException('Invalid value for: cursor');
    const byPrinter = provider && { provider };
    const [rows, counted] = await Promise.all([
      this.database.printOrder.findMany({
        where: {
          ...byPrinter,
          status: group ? { in: groups[group] } : { not: 'cancelled' },
          ...(after && { number: { lt: after.number } }),
        },
        orderBy: { number: 'desc' },
        take: limit + 1,
        include: productionFields,
      }),
      this.database.printOrder.groupBy({
        by: ['status'],
        where: { ...byPrinter },
        _count: { _all: true },
      }),
    ]);
    const countOf = (wanted: ProductionGroup) =>
      counted
        .filter(({ status }) => groups[wanted].includes(status as PrintOrderStatus))
        .reduce((total, { _count }) => total + _count._all, 0);
    return {
      ...toPage(rows, limit, (row) => toProductionOrder(row, this.codes)),
      counts: {
        to_print: countOf('to_print'),
        printing: countOf('printing'),
        printed: countOf('printed'),
        shipped: countOf('shipped'),
        delivered: countOf('delivered'),
        failed: countOf('failed'),
      },
    };
  }

  async get(id: string): Promise<ProductionOrder> {
    const row = await this.database.printOrder.findUnique({
      where: { id },
      include: productionFields,
    });
    if (!row) throw new NotFoundException('Not found.');
    return toProductionOrder(row, this.codes);
  }

  /** What our own people finished by hand. Saying the same twice is fine. */
  async report(
    operatorId: string,
    id: string,
    { status, carrier, trackingCode, trackingUrl }: ReportProgressRequest,
  ): Promise<ProductionOrder> {
    await this.changing(id, async (tx, order) => {
      if (order.provider !== 'in_house') {
        throw new ConflictException('The printer of this order reports by itself.');
      }
      if (order.status === status) return;
      const tracking = { carrier, code: trackingCode, url: trackingUrl };
      const moved =
        order.status !== 'queued' && (await advancePrintOrder(tx, order, status, { tracking }));
      if (!moved) throw new ConflictException(`This order is ${order.status}.`);
      await this.audit(tx, operatorId, order, 'print_order.progressed', { status });
    });
    return this.get(id);
  }

  /** Takes an order out of the dead letters. Asking twice gives one parcel. */
  async retry(operatorId: string, id: string): Promise<ProductionOrder> {
    const submission = await this.changing(id, async (tx, order) => {
      if (order.status === 'queued') return undefined;
      if (order.status !== 'failed') throw new ConflictException(`This order is ${order.status}.`);
      // Without an answer the printer may have it. Then it has to recognise the reference.
      const next = order.submission + (order.failure === 'unavailable' ? 0 : 1);
      await this.startAgain(tx, order, { submission: next });
      await this.audit(tx, operatorId, order, 'print_order.retried');
      return next;
    });
    if (submission) await this.queue.submit(id, submission).catch(() => undefined);
    return this.get(id);
  }

  async assign(
    operatorId: string,
    id: string,
    provider: PrintProviderCode,
  ): Promise<ProductionOrder> {
    if (!this.printers.has(provider)) throw new BadRequestException('Invalid value for: provider');
    const moved = await this.changing(id, async (tx, order) => {
      if (order.provider === provider) return undefined;
      if (!canMove(order)) throw new ConflictException(`This order is ${order.status}.`);
      const submission = order.submission + 1;
      await this.startAgain(tx, order, {
        submission,
        provider,
        productionMode: productionModeOf(provider),
      });
      await this.audit(tx, operatorId, order, 'print_order.moved', { provider });
      const previous: CancelPrintJob = {
        provider: order.provider as PrintProviderCode,
        reference: printReference(id, order.submission),
        providerOrderId: order.providerOrderId,
      };
      return { submission, previous };
    });
    if (moved) {
      // The printer it leaves may have it after all.
      await this.queue.cancel(moved.previous).catch(() => undefined);
      await this.queue.submit(id, moved.submission).catch(() => undefined);
    }
    return this.get(id);
  }

  /** The package says for whom it is, so it is written down who opened it. */
  async package(operatorId: string, id: string, origin: string): Promise<PrintPackage> {
    const key = await this.changing(id, async (tx, order) => {
      if (!order.packageKey) throw new ConflictException('There is no package for this order.');
      await this.audit(tx, operatorId, order, 'print_order.package_opened');
      return order.packageKey;
    });
    return { url: await this.storage.signDownload(key, origin) };
  }

  /** News from a printer outside. Each message counts once, whatever happens to it. */
  async receive(code: PrintProviderCode, event: PrintEvent): Promise<void> {
    const reference = readPrintReference(event.reference);
    try {
      await this.database.$transaction(async (tx) => {
        await tx.webhookEvent.create({ data: { provider: code, eventId: event.eventId } });
        const order = reference && (await lockPrintOrder(tx, reference.orderId));
        // About a hand-over that was taken back, or to someone else.
        if (order?.provider !== code || order.submission !== reference?.submission) return;
        if (event.status === 'failed') await failPrintOrder(tx, order, 'rejected');
        else await advancePrintOrder(tx, order, event.status, { tracking: event.tracking });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }

  private get codes(): PrintProviderCode[] {
    return [...this.printers.keys()];
  }

  private changing<T>(
    id: string,
    run: (tx: Prisma.TransactionClient, order: PrintOrderRow) => Promise<T>,
  ): Promise<T> {
    return this.database.$transaction(async (tx) => {
      const order = await lockPrintOrder(tx, id);
      if (!order) throw new NotFoundException('Not found.');
      return run(tx, order);
    });
  }

  private startAgain(
    tx: Prisma.TransactionClient,
    order: PrintOrderRow,
    changes: Prisma.PrintOrderUncheckedUpdateInput,
  ): Promise<void> {
    return changePrintOrder(tx, order, {
      ...changes,
      status: 'queued',
      failure: null,
      providerOrderId: null,
      checkedAt: null,
      submittedAt: null,
      printedAt: null,
      carrier: null,
      trackingCode: null,
      trackingUrl: null,
    });
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorUserId: string,
    { id, editionId }: PrintOrderRow,
    action: Action,
    metadata?: Record<string, string>,
  ): Promise<void> {
    const { tenantId } = await tx.edition.findUniqueOrThrow({
      where: { id: editionId },
      select: { tenantId: true },
    });
    await recordAudit(tx, {
      tenantId,
      actorUserId,
      action,
      resourceType: 'print_order',
      resourceId: id,
      ...(metadata && { metadata }),
    });
  }
}
