import {
  type GiftDetail,
  giftDetailSchema,
  type GiftPage,
  giftPageSchema,
  type GiftPreview,
  giftPreviewSchema,
  type MockPaymentView,
  mockPaymentSchema,
  type PaymentPage,
  paymentPageSchema,
  type PaymentView,
  paymentSchema,
  type PlanList,
  planListSchema,
  planQuoteSchema,
  type PlanQuote,
  type Receipt,
  receiptSchema,
  type SubscriptionOverview,
  subscriptionOverviewSchema,
} from '@fgos/contracts';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { type ApiResult, callApi } from './api';
import { load } from './family-api';

const part = encodeURIComponent;
const family = (familyId: string) => `/families/${part(familyId)}`;

/** What is for sale. Everybody can see it. */
export async function loadPlans(): Promise<PlanList> {
  const result = await callApi('/plans', { schema: planListSchema });
  if (!result.ok) throw new Error(`The API answered ${result.status ?? 'nothing'}`);
  return result.data;
}

export const loadSubscription = (familyId: string): Promise<SubscriptionOverview> =>
  load(`${family(familyId)}/subscription`, subscriptionOverviewSchema);

export const loadQuote = (
  familyId: string,
  choice: { planCode: string; interval: string },
): Promise<PlanQuote> =>
  load(`${family(familyId)}/subscription/quote?${new URLSearchParams(choice)}`, planQuoteSchema);

export const loadPayments = (familyId: string, cursor?: string): Promise<PaymentPage> =>
  load(
    `${family(familyId)}/payments?${new URLSearchParams({ limit: '12', ...(cursor && { cursor }) })}`,
    paymentPageSchema,
  );

export const loadPayment = (id: string): Promise<PaymentView> =>
  load(`/payments/${part(id)}`, paymentSchema);
export const loadReceipt = (id: string): Promise<Receipt> =>
  load(`/payments/${part(id)}/receipt`, receiptSchema);

export const loadGifts = (cursor?: string): Promise<GiftPage> =>
  load(`/gifts?${new URLSearchParams({ limit: '20', ...(cursor && { cursor }) })}`, giftPageSchema);
export const loadGift = (id: string): Promise<GiftDetail> =>
  load(`/gifts/${part(id)}`, giftDetailSchema);

/** The code is in the body, so it never stands in a log. */
export const previewGift = async (code: string): Promise<ApiResult<GiftPreview>> =>
  callApi('/gifts/preview', {
    method: 'POST',
    body: { code },
    forwardedFor: (await headers()).get('x-forwarded-for'),
    schema: giftPreviewSchema,
  });

/** Only there where no real money is taken. */
export async function loadMockPayment(id: string): Promise<MockPaymentView> {
  const result = await callApi(`/mock-payments/${part(id)}`, { schema: mockPaymentSchema });
  if (result.ok) return result.data;
  if (result.status === 404) notFound();
  throw new Error(`The API answered ${result.status ?? 'nothing'}`);
}
