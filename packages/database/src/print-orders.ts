import {
  canAdvance,
  canFail,
  editionStatusFor,
  type PrintFailure,
  type PrintOrderStatus,
  type PrintStep,
  publishedEditionStatuses,
} from '@fgos/domain';
import type { Prisma } from '../generated/prisma/client.js';

type Transaction = Prisma.TransactionClient;
type Changes = Omit<Prisma.PrintOrderUncheckedUpdateInput, 'updatedAt'>;

export interface PrintTracking {
  carrier?: string | undefined;
  code?: string | undefined;
  url?: string | undefined;
}

/**
 * Every change to an order starts here. Orders of one edition wait for each other on the edition
 * itself, because together they decide its status.
 */
export async function lockPrintOrder(tx: Transaction, id: string) {
  await tx.$queryRaw`
    SELECT 1 FROM editions
    WHERE id = (SELECT edition_id FROM print_orders WHERE id = ${id}::uuid) FOR UPDATE`;
  return tx.printOrder.findUnique({ where: { id } });
}
export type PrintOrderRow = NonNullable<Awaited<ReturnType<typeof lockPrintOrder>>>;

/** Writes to an order that is locked, and lets its edition follow. */
export async function changePrintOrder(
  tx: Transaction,
  { id, editionId }: Pick<PrintOrderRow, 'id' | 'editionId'>,
  changes: Changes,
): Promise<void> {
  await tx.printOrder.update({ where: { id }, data: { ...changes, updatedAt: new Date() } });
  await syncEditionStatus(tx, editionId);
}

/** Call this with the edition locked. */
export async function syncEditionStatus(tx: Transaction, editionId: string): Promise<void> {
  const orders = await tx.printOrder.findMany({ where: { editionId }, select: { status: true } });
  // The database's check constraint guarantees this union.
  const status = editionStatusFor(orders.map((order) => order.status as PrintOrderStatus));
  await tx.edition.updateMany({
    where: { id: editionId, status: { in: publishedEditionStatuses.filter((s) => s !== status) } },
    data: { status, updatedAt: new Date() },
  });
}

const momentOf = {
  submitted: 'submittedAt',
  printing: undefined,
  printed: 'printedAt',
  shipped: 'shippedAt',
  delivered: 'deliveredAt',
} as const satisfies Record<PrintStep, keyof PrintOrderRow | undefined>;

/** Moves a locked order forward. False when this is old news, and then nothing changes. */
export async function advancePrintOrder(
  tx: Transaction,
  order: PrintOrderRow,
  step: PrintStep,
  { tracking, ...also }: Changes & { tracking?: PrintTracking | undefined } = {},
): Promise<boolean> {
  if (!canAdvance(order.status as PrintOrderStatus, step)) return false;
  const moment = momentOf[step];
  await changePrintOrder(tx, order, {
    ...also,
    status: step,
    ...(moment && { [moment]: new Date() }),
    ...(tracking?.carrier && { carrier: tracking.carrier }),
    ...(tracking?.code && { trackingCode: tracking.code }),
    ...(tracking?.url && { trackingUrl: tracking.url }),
  });
  return true;
}

/** Sets a locked order aside until a person looks at it. */
export async function failPrintOrder(
  tx: Transaction,
  order: PrintOrderRow,
  failure: PrintFailure,
): Promise<boolean> {
  if (!canFail(order.status as PrintOrderStatus)) return false;
  await changePrintOrder(tx, order, { status: 'failed', failure });
  return true;
}
