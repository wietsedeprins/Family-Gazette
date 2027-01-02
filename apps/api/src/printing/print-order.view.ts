import {
  type PrintOrder,
  type ProductionOrder,
  type ShippingAddress,
  shippingAddressSchema,
} from '@fgos/contracts';
import type { Prisma } from '@fgos/database';
import {
  canAdvance,
  canCancelPrintOrder,
  type FamilyRole,
  hasFamilyPermission,
  type PrintFailure,
  type PrintOrderStatus,
  type PrintProviderCode,
  productionModeOf,
  type PublicationType,
} from '@fgos/domain';

const editionFields = {
  select: {
    familyId: true,
    tenantId: true,
    publicationType: true,
    periodStart: true,
    periodEnd: true,
    title: true,
  },
} as const;

export const orderFields = {
  recipients: { select: { displayName: true } },
  editions: editionFields,
} satisfies Prisma.PrintOrderInclude;
export type OrderRow = Prisma.PrintOrderGetPayload<{ include: typeof orderFields }>;

export const productionFields = {
  editions: {
    select: {
      ...editionFields.select,
      generatedDocuments: {
        where: { documentType: 'print_pdf' },
        select: { pageCount: true },
      },
    },
  },
} satisfies Prisma.PrintOrderInclude;
export type ProductionRow = Prisma.PrintOrderGetPayload<{ include: typeof productionFields }>;

const toDay = (date: Date) => date.toISOString().slice(0, 10);

const addressOf = (row: { shippingAddressSnapshot: unknown }): ShippingAddress =>
  shippingAddressSchema.parse(row.shippingAddressSnapshot);

function common(row: Omit<OrderRow, 'recipients'>) {
  const { carrier, trackingCode: code, trackingUrl: url } = row;
  return {
    id: row.id,
    number: row.number,
    // The database's check constraints guarantee these unions.
    publicationType: row.editions.publicationType as PublicationType,
    periodStart: toDay(row.editions.periodStart),
    periodEnd: toDay(row.editions.periodEnd),
    copies: row.copies,
    status: row.status as PrintOrderStatus,
    tracking: (carrier ?? code ?? url) ? { carrier, code, url } : null,
    createdAt: row.createdAt.toISOString(),
    printedAt: row.printedAt?.toISOString() ?? null,
    shippedAt: row.shippedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPrintOrder(
  { userId, role }: { userId: string; role: FamilyRole },
  row: OrderRow,
): PrintOrder {
  const order = common(row);
  const mode = productionModeOf(row.provider as PrintProviderCode);
  return {
    ...order,
    editionId: row.editionId,
    recipient: { id: row.recipientId, displayName: row.recipients.displayName },
    title: row.editions.title,
    address: hasFamilyPermission(role, 'recipients:read') ? addressOf(row) : null,
    notify: row.orderedBy === userId ? row.notify : null,
    canCancel:
      hasFamilyPermission(role, 'editions:manage') && canCancelPrintOrder(order.status, mode),
  };
}

/** Another printer can take over until someone starts. */
export const canMove = ({ status, provider }: { status: string; provider: string }) =>
  status === 'queued' || status === 'failed' || (status === 'submitted' && provider === 'in_house');

export function toProductionOrder(
  row: ProductionRow,
  printers: readonly PrintProviderCode[],
): ProductionOrder {
  const order = common(row);
  const provider = row.provider as PrintProviderCode;
  const { city, countryCode } = addressOf(row);
  // An order that waits for the worker has no files to print yet.
  const ours = provider === 'in_house' && order.status !== 'queued';
  const steps = ['printing', 'printed', 'shipped', 'delivered'] as const;
  return {
    ...order,
    pageCount: row.editions.generatedDocuments[0]?.pageCount ?? 0,
    city,
    countryCode,
    provider,
    failure: row.failure as PrintFailure | null,
    nextSteps: ours ? steps.filter((step) => canAdvance(order.status, step)) : [],
    canRetry: order.status === 'failed',
    canMoveTo: canMove(row) ? printers.filter((code) => code !== provider) : [],
    hasPackage: row.packageKey !== null,
  };
}
