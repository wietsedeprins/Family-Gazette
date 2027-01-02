import {
  type PaymentView,
  paymentPageSchema,
  planListSchema,
  type SubscriptionOverview,
  subscriptionOverviewSchema,
} from '@fgos/contracts';
import { type Plant, plantOf } from '@fgos/design';
import type { ApiClient, ApiResult } from './api-client';

export interface Garden {
  overview: SubscriptionOverview;
  plant: Plant;
  /** The newest first. Undefined for who may not see them. */
  payments: PaymentView[] | undefined;
}

/** What grows for one family, and what was paid for it. */
export async function readGarden(api: ApiClient, familyId: string): Promise<ApiResult<Garden>> {
  const path = `/families/${encodeURIComponent(familyId)}`;
  const [overview, offer] = await Promise.all([
    api.request(`${path}/subscription`, { schema: subscriptionOverviewSchema }),
    api.request('/plans', { schema: planListSchema }),
  ]);
  if (!overview.ok) return overview;
  if (!offer.ok) return offer;
  const payments = overview.data.canManage
    ? await api.request(`${path}/payments?limit=6`, { schema: paymentPageSchema })
    : undefined;
  if (payments && !payments.ok) return payments;
  const codes = offer.data.plans.map(({ code }) => code);
  return {
    ok: true,
    data: {
      overview: overview.data,
      plant: plantOf(codes, overview.data.subscription?.planCode),
      payments: payments?.data.items,
    },
  };
}

/** The code of a present, from what somebody typed or from the link in the mail. */
export function readGiftText(text: string): string | undefined {
  const typed = (text.split('#').at(-1) ?? '').replace(/[\s-]/g, '');
  return /^[0-9a-z]{16}$/i.test(typed) ? typed.toUpperCase() : undefined;
}
