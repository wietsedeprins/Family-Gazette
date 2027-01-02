import {
  type EditionDetail,
  editionDetailSchema,
  type PrintOptions,
  printOptionsSchema,
  type PrintOrder,
  printOrderPageSchema,
  type SubscriptionOverview,
  subscriptionOverviewSchema,
} from '@fgos/contracts';
import type { ApiClient, ApiResult } from './api-client';

const part = encodeURIComponent;

export interface PlatformOfEdition {
  edition: EditionDetail;
  /** The newest first. */
  orders: PrintOrder[];
  /** For whom it can be printed. Empty for who may not order. */
  recipients: PrintOptions['recipients'];
  /** How much paper there is this month. Undefined for who may not order. */
  plan: Pick<SubscriptionOverview, 'entitlements' | 'usage'> | undefined;
}

/** Everything about one edition on paper: what was ordered, and who can get one. */
export async function readPlatform(
  api: ApiClient,
  familyId: string,
  editionId: string,
): Promise<ApiResult<PlatformOfEdition>> {
  const path = `/editions/${part(editionId)}`;
  const query = new URLSearchParams({ editionId, limit: '50' }).toString();
  const [edition, orders] = await Promise.all([
    api.request(path, { schema: editionDetailSchema }),
    api.request(`/families/${part(familyId)}/print-orders?${query}`, {
      schema: printOrderPageSchema,
    }),
  ]);
  if (!edition.ok) return edition;
  if (!orders.ok) return orders;
  const [options, plan] = edition.data.canPrint
    ? await Promise.all([
        api.request(`${path}/print-options`, { schema: printOptionsSchema }),
        api.request(`/families/${part(familyId)}/subscription`, {
          schema: subscriptionOverviewSchema,
        }),
      ])
    : [];
  if (options && !options.ok) return options;
  if (plan && !plan.ok) return plan;
  return {
    ok: true,
    data: {
      edition: edition.data,
      orders: orders.data.items,
      recipients: options?.data.recipients ?? [],
      plan: plan?.data,
    },
  };
}

/** The order that the screen is about: the one that was asked for, or the newest that goes on. */
export const orderToShow = (
  orders: readonly PrintOrder[],
  wanted: string | undefined,
): PrintOrder | undefined =>
  orders.find(({ id }) => id === wanted) ??
  orders.find(({ status }) => status !== 'cancelled') ??
  orders[0];

/** Names one order form. It only has to differ from the other forms for the same edition. */
export const newOrderKey = (): string =>
  [Date.now(), Math.random() * 2 ** 50, Math.random() * 2 ** 50]
    .map((part) => Math.floor(part).toString(36))
    .join('-')
    .padEnd(16, '0');
