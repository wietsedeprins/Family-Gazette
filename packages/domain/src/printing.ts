import type { EditionStatus } from './publication.js';
import type { TenantRole, TenantType } from './tenancy.js';

/** Who can make a gazette on paper. Each has an adapter in `packages/integrations`. */
export const printProviders = ['mock', 'in_house', 'external'] as const;
export type PrintProviderCode = (typeof printProviders)[number];

export const productionModes = ['in_house', 'external'] as const;
export type ProductionMode = (typeof productionModes)[number];
export const productionModeOf = (provider: PrintProviderCode): ProductionMode =>
  provider === 'in_house' ? 'in_house' : 'external';

/**
 * The same states for every printer. `queued` waits to be handed over and `submitted` means that
 * the printer has it. `failed` is the dead letter: nothing happens until a person looks at it.
 */
export const printOrderStatuses = [
  'queued',
  'submitted',
  'printing',
  'printed',
  'shipped',
  'delivered',
  'failed',
  'cancelled',
] as const;
export type PrintOrderStatus = (typeof printOrderStatuses)[number];

/**
 * `unavailable`: the printer did not answer. `rejected`: the printer refused or gave up.
 * `invalid`: our own file is missing or damaged.
 */
export const printFailures = ['unavailable', 'rejected', 'invalid'] as const;
export type PrintFailure = (typeof printFailures)[number];

/** What a printer or an operator can report, in the order in which it happens. */
export const printSteps = ['submitted', 'printing', 'printed', 'shipped', 'delivered'] as const;
export type PrintStep = (typeof printSteps)[number];

const isStep = (status: PrintOrderStatus): status is PrintStep =>
  (printSteps as readonly string[]).includes(status);

/**
 * News can arrive twice, late or in the wrong order, so an order only moves forward, and may skip
 * steps. What is delivered or cancelled stays so, and a failed order waits for a person.
 */
export function canAdvance(from: PrintOrderStatus, to: PrintStep): boolean {
  if (from === 'queued') return true;
  return isStep(from) && printSteps.indexOf(to) > printSteps.indexOf(from);
}

/** A printer that already sent it cannot report that it failed. */
export const canFail = (from: PrintOrderStatus): boolean =>
  ['queued', 'submitted', 'printing', 'printed'].includes(from);

/** Until someone starts. Another company that has the order does not give it back. */
export const canCancelPrintOrder = (status: PrintOrderStatus, mode: ProductionMode): boolean =>
  status === 'queued' || status === 'failed' || (status === 'submitted' && mode === 'in_house');

const editionStatusOf: Record<PrintOrderStatus, EditionStatus> = {
  cancelled: 'rendered',
  queued: 'queued_for_print',
  submitted: 'queued_for_print',
  failed: 'queued_for_print',
  printing: 'printing',
  printed: 'printing',
  shipped: 'shipped',
  delivered: 'delivered',
};
const editionOrder: readonly EditionStatus[] = [
  'rendered',
  'queued_for_print',
  'printing',
  'shipped',
  'delivered',
];

/** An edition says how far its furthest order came. */
export function editionStatusFor(orders: readonly PrintOrderStatus[]): EditionStatus {
  const furthest = Math.max(0, ...orders.map((s) => editionOrder.indexOf(editionStatusOf[s])));
  return editionOrder[furthest] ?? 'rendered';
}

/** Only the people of the company itself see orders of every family. */
export const canRunProduction = (role: TenantRole, tenantType: TenantType): boolean =>
  tenantType === 'platform' && ['owner', 'admin', 'editor'].includes(role);

/** What a printer knows an order by. The same key never gives two parcels. */
export const printReference = (orderId: string, submission: number) => `${orderId}-${submission}`;

/** Undefined when it is not one of ours. */
export function readPrintReference(
  reference: string,
): { orderId: string; submission: number } | undefined {
  const [, orderId, submission] =
    /^([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})-(\d{1,6})$/.exec(reference) ?? [];
  return orderId && submission ? { orderId, submission: Number(submission) } : undefined;
}

/** The moments that the person who ordered hears about. */
export const notifiedStatuses = ['shipped', 'delivered'] as const satisfies readonly PrintStep[];

export const PRINT_QUEUE = 'print-orders';
export const SUBMIT_PRINT_ORDER = 'submit';
export const CANCEL_PRINT_ORDER = 'cancel';
export interface SubmitPrintJob {
  orderId: string;
}
/** Everything about the hand-over that is taken back, because the order itself may have moved on. */
export interface CancelPrintJob {
  provider: PrintProviderCode;
  reference: string;
  providerOrderId: string | null;
}
/** One job per hand-over, whoever asks for it. */
export const submitJobId = (orderId: string, submission: number) =>
  `${SUBMIT_PRINT_ORDER}-${printReference(orderId, submission)}`;

/** The name of the last part is what an operator sees after downloading. */
export const printPackageKey = (orderId: string, attempt: string, number: number) =>
  `print-orders/${orderId}/${attempt}/krant-${number}.zip`;
