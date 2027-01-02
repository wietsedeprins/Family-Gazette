import { z } from 'zod';
import { emailSchema } from './identity.js';
import { page } from './tenancy.js';

const minorSchema = z.number().int().min(0);
const currencySchema = z.string().length(3);
const intervalSchema = z.enum(['month', 'year']);
const planCodeSchema = z.string().min(1).max(31);
const moment = z.iso.datetime();

/** What a family can do. `null` means without a limit. */
export const entitlementsSchema = z.strictObject({
  recipients: z.number().int(),
  imagesPerMessage: z.number().int(),
  messagesPerMonth: z.number().int().nullable(),
  gazettesPerMonth: z.number().int(),
  publicationTypes: z.array(z.enum(['gazette', 'yearbook', 'special'])),
  printsPerMonth: z.number().int(),
});
export type EntitlementsView = z.infer<typeof entitlementsSchema>;

export const planSchema = z.strictObject({
  code: z.string(),
  name: z.string(),
  description: z.string(),
  monthMinor: minorSchema,
  yearMinor: minorSchema,
  entitlements: entitlementsSchema,
  /** Empty when it cannot be given as a present. */
  giftPrices: z.array(z.strictObject({ months: z.number().int(), amountMinor: minorSchema })),
});
export type PlanView = z.infer<typeof planSchema>;

/** Every amount is in the smallest unit of the currency, with VAT included. */
export const planListSchema = z.strictObject({
  currency: currencySchema,
  /** What a family without a subscription can do. */
  free: entitlementsSchema,
  /** From small to large. */
  plans: z.array(planSchema),
});
export type PlanList = z.infer<typeof planListSchema>;

const subscriptionSchema = z.strictObject({
  planCode: z.string(),
  planName: z.string(),
  /** `once` was a present and ends by itself. */
  interval: z.enum(['month', 'year', 'once']),
  status: z.enum(['trialing', 'active', 'past_due']),
  currentPeriodStart: moment,
  currentPeriodEnd: moment,
  /** What is charged at the end of this period. Null when it ends then. */
  renewal: z
    .strictObject({
      planCode: z.string(),
      planName: z.string(),
      interval: intervalSchema,
      amountMinor: minorSchema,
    })
    .nullable(),
  currency: currencySchema,
  /** After a failed payment: until when the family keeps everything. */
  graceEndsAt: moment.nullable(),
});

export const subscriptionOverviewSchema = z.strictObject({
  familyId: z.uuid(),
  /** Null for a family that uses the free plan. */
  subscription: subscriptionSchema.nullable(),
  entitlements: entitlementsSchema,
  /** Counted in this calendar month, except for the recipients. */
  usage: z.strictObject({
    recipients: z.number().int(),
    messages: z.number().int(),
    prints: z.number().int(),
  }),
  /** Whether the person who asks can choose, pay and cancel. */
  canManage: z.boolean(),
  /** Whether they can unpack a present for this family. */
  canRedeem: z.boolean(),
});
export type SubscriptionOverview = z.infer<typeof subscriptionOverviewSchema>;

export const choosePlanRequestSchema = z.object({
  planCode: planCodeSchema,
  interval: intervalSchema,
});
export type ChoosePlanRequest = z.infer<typeof choosePlanRequestSchema>;

/** What choosing this plan would do, before anybody decides. */
export const planQuoteSchema = z.strictObject({
  effect: z.enum([
    /** The family has this already. */
    'none',
    /** Takes back a cancellation or a planned change. */
    'keep',
    /** Starts as soon as `amountMinor` is paid. */
    'pay_now',
    /** Starts at `startsAt`, and is charged then. */
    'later',
    /** Not before what runs now has ended. */
    'refused',
  ]),
  amountMinor: minorSchema,
  /** What is left of the current plan, already taken off. */
  creditMinor: minorSchema,
  currency: currencySchema,
  startsAt: moment.nullable(),
});
export type PlanQuote = z.infer<typeof planQuoteSchema>;

/** The page of the payment company. Null when there is nothing to pay. */
export const planChoiceSchema = z.strictObject({
  effect: z.enum(['none', 'keep', 'pay_now', 'later']),
  paymentId: z.uuid().nullable(),
  checkoutUrl: z.url().nullable(),
});
export type PlanChoice = z.infer<typeof planChoiceSchema>;

export const paymentSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid().nullable(),
  giftId: z.uuid().nullable(),
  purpose: z.enum(['start', 'renewal', 'change', 'gift']),
  planName: z.string(),
  interval: z.enum(['month', 'year', 'once']),
  months: z.number().int(),
  amountMinor: minorSchema,
  creditMinor: minorSchema,
  currency: currencySchema,
  status: z.enum(['pending', 'authorized', 'paid', 'failed', 'refunded', 'cancelled']),
  createdAt: moment,
  paidAt: moment.nullable(),
  /** Null until it is paid. */
  receiptNumber: z.string().nullable(),
  /** To go on with a payment that is still open. Only for who started it. */
  checkoutUrl: z.url().nullable(),
});
export type PaymentView = z.infer<typeof paymentSchema>;
export const paymentPageSchema = page(paymentSchema);
export type PaymentPage = z.infer<typeof paymentPageSchema>;

export const receiptSchema = z.strictObject({
  number: z.string(),
  paidAt: moment,
  refundedAt: moment.nullable(),
  seller: z.strictObject({ name: z.string(), address: z.string(), vatNumber: z.string() }),
  /** Null when that person has no account any more. */
  buyer: z.strictObject({ name: z.string(), email: z.string() }).nullable(),
  purpose: paymentSchema.shape.purpose,
  planName: z.string(),
  interval: paymentSchema.shape.interval,
  months: z.number().int(),
  creditMinor: minorSchema,
  netMinor: minorSchema,
  vatMinor: minorSchema,
  vatRateBasisPoints: z.number().int(),
  vatCountry: z.string(),
  amountMinor: minorSchema,
  currency: currencySchema,
});
export type Receipt = z.infer<typeof receiptSchema>;

const personSchema = z.string().trim().min(1).max(80);
export const maxGiftMessage = 400;

export const createGiftRequestSchema = z
  .object({
    planCode: planCodeSchema,
    months: z.number().int().min(1).max(36),
    senderName: personSchema,
    recipientName: personSchema,
    message: z.string().trim().max(maxGiftMessage).default(''),
    /** `print`: the buyer prints the packet. `email`: we mail the code to the other person. */
    delivery: z.enum(['print', 'email']),
    recipientEmail: emailSchema.nullable().default(null),
  })
  .refine(({ delivery, recipientEmail }) => delivery === 'print' || recipientEmail !== null, {
    path: ['recipientEmail'],
    message: 'is needed to mail the present',
  });
export type CreateGiftRequest = z.input<typeof createGiftRequestSchema>;
export type CreateGift = z.output<typeof createGiftRequestSchema>;

export const giftCheckoutSchema = z.strictObject({
  giftId: z.uuid(),
  paymentId: z.uuid(),
  checkoutUrl: z.url(),
});
export type GiftCheckout = z.infer<typeof giftCheckoutSchema>;

export const giftSchema = z.strictObject({
  id: z.uuid(),
  /** The payment that counts: the last one. */
  paymentId: z.uuid().nullable(),
  planCode: z.string(),
  planName: z.string(),
  months: z.number().int(),
  amountMinor: minorSchema,
  currency: currencySchema,
  senderName: z.string(),
  recipientName: z.string(),
  message: z.string(),
  delivery: z.enum(['print', 'email']),
  recipientEmail: z.string().nullable(),
  /** `pending` is not paid yet, `void` was paid back. */
  status: z.enum(['pending', 'active', 'redeemed', 'expired', 'void']),
  expiresAt: moment.nullable(),
  redeemedAt: moment.nullable(),
  createdAt: moment,
});
export type Gift = z.infer<typeof giftSchema>;
export const giftPageSchema = page(giftSchema);
export type GiftPage = z.infer<typeof giftPageSchema>;

/** For who bought it. The code is there for as long as it can be used. */
export const giftDetailSchema = giftSchema.extend({ code: z.string().nullable() });
export type GiftDetail = z.infer<typeof giftDetailSchema>;

const giftCodeSchema = z.string().trim().min(16).max(40);
export const giftCodeRequestSchema = z.object({ code: giftCodeSchema });
export type GiftCodeRequest = z.infer<typeof giftCodeRequestSchema>;

/** What someone with the code sees before signing in. */
export const giftPreviewSchema = z.strictObject({
  planName: z.string(),
  months: z.number().int(),
  senderName: z.string(),
  recipientName: z.string(),
  message: z.string(),
  entitlements: entitlementsSchema,
  expiresAt: moment,
});
export type GiftPreview = z.infer<typeof giftPreviewSchema>;

export const redeemGiftRequestSchema = z.object({ code: giftCodeSchema, familyId: z.uuid() });
export type RedeemGiftRequest = z.infer<typeof redeemGiftRequestSchema>;

/** The page on which a pretended payment is made. Only where no real money is taken. */
export const mockPaymentSchema = z.strictObject({
  description: z.string(),
  amountMinor: minorSchema,
  currency: currencySchema,
  status: z.enum(['pending', 'paid', 'failed', 'cancelled', 'refunded']),
  /** Whether later payments follow without asking. */
  recurring: z.boolean(),
  returnUrl: z.url().nullable(),
});
export type MockPaymentView = z.infer<typeof mockPaymentSchema>;
export const completeMockPaymentRequestSchema = z.object({
  /** `paid_once`: this one works and the next ones fail. */
  outcome: z.enum(['paid', 'paid_once', 'failed', 'cancelled']),
});
export type CompleteMockPaymentRequest = z.infer<typeof completeMockPaymentRequestSchema>;
