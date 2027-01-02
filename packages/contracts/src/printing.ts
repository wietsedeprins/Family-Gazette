import { z } from 'zod';
import { addressSchema } from './families.js';
import { page, pageQuerySchema } from './tenancy.js';

const statusSchema = z.enum([
  'queued',
  'submitted',
  'printing',
  'printed',
  'shipped',
  'delivered',
  'failed',
  'cancelled',
]);
export const printProviderSchema = z.enum(['mock', 'in_house', 'external']);

/** Chosen by whoever asks, once per intention, so that asking again never gives a second parcel. */
export const idempotencyKeySchema = z.string().regex(/^[\w-]{16,100}$/);

export const createPrintOrderRequestSchema = z.object({
  /** By default the person the edition was made for. */
  recipientId: z.uuid().optional(),
  copies: z.number().int().min(1).max(20).default(1),
  /** An e-mail to who ordered, when it is sent and when it arrived. */
  notify: z.boolean().default(true),
});
export type CreatePrintOrderRequest = z.input<typeof createPrintOrderRequestSchema>;
export type CreatePrintOrder = z.output<typeof createPrintOrderRequestSchema>;

export const updatePrintOrderRequestSchema = z.object({ notify: z.boolean() });
export type UpdatePrintOrderRequest = z.infer<typeof updatePrintOrderRequestSchema>;

/** As it was when the order was made. */
export const shippingAddressSchema = z.strictObject({
  name: z.string().min(1),
  ...addressSchema.shape,
});
export type ShippingAddress = z.infer<typeof shippingAddressSchema>;

export const printOrderQuerySchema = pageQuerySchema.extend({
  editionId: z.uuid().optional(),
  recipientId: z.uuid().optional(),
});
export type PrintOrderQuery = z.infer<typeof printOrderQuerySchema>;

const trackingSchema = z.strictObject({
  carrier: z.string().nullable(),
  code: z.string().nullable(),
  url: z.url({ protocol: /^https$/ }).nullable(),
});

const publicationFields = {
  publicationType: z.enum(['gazette', 'yearbook', 'special']),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
};

const moments = {
  createdAt: z.iso.datetime(),
  printedAt: z.iso.datetime().nullable(),
  shippedAt: z.iso.datetime().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
};

export const printOrderSchema = z.strictObject({
  id: z.uuid(),
  /** What people call it. */
  number: z.number().int(),
  editionId: z.uuid(),
  recipient: z.strictObject({ id: z.uuid(), displayName: z.string() }),
  ...publicationFields,
  title: z.string().nullable(),
  copies: z.number().int(),
  status: statusSchema,
  /** Null for who may not see addresses. */
  address: shippingAddressSchema.nullable(),
  tracking: trackingSchema.nullable(),
  ...moments,
  /** Whether the person who asks gets e-mail about it. Null when someone else ordered. */
  notify: z.boolean().nullable(),
  canCancel: z.boolean(),
});
export type PrintOrder = z.infer<typeof printOrderSchema>;
export const printOrderPageSchema = page(printOrderSchema);
export type PrintOrderPage = z.infer<typeof printOrderPageSchema>;

/** For whom this edition can be printed now. */
export const printOptionsSchema = z.strictObject({
  recipients: z.array(
    z.strictObject({
      id: z.uuid(),
      displayName: z.string(),
      /** Null when there is none yet. */
      address: shippingAddressSchema.nullable(),
      /** An order that is still on its way, which stands in the way of a second one. */
      openOrderId: z.uuid().nullable(),
    }),
  ),
});
export type PrintOptions = z.infer<typeof printOptionsSchema>;

/** The board of the printing house. */
export const productionGroupSchema = z.enum([
  'to_print',
  'printing',
  'printed',
  'shipped',
  'delivered',
  'failed',
]);
export type ProductionGroup = z.infer<typeof productionGroupSchema>;

export const productionQuerySchema = pageQuerySchema.extend({
  group: productionGroupSchema.optional(),
  provider: printProviderSchema.optional(),
});
export type ProductionQuery = z.infer<typeof productionQuerySchema>;

/** Without names, titles or streets: the board is about parcels, not about families. */
export const productionOrderSchema = z.strictObject({
  id: z.uuid(),
  number: z.number().int(),
  ...publicationFields,
  pageCount: z.number().int(),
  copies: z.number().int(),
  city: z.string(),
  countryCode: z.string(),
  provider: printProviderSchema,
  status: statusSchema,
  failure: z.enum(['unavailable', 'rejected', 'invalid']).nullable(),
  tracking: trackingSchema.nullable(),
  ...moments,
  /** What an operator can report now. Empty when the printer is another company. */
  nextSteps: z.array(z.enum(['printing', 'printed', 'shipped', 'delivered'])),
  canRetry: z.boolean(),
  /** Other printers that can take it over. */
  canMoveTo: z.array(printProviderSchema),
  hasPackage: z.boolean(),
});
export type ProductionOrder = z.infer<typeof productionOrderSchema>;

export const productionPageSchema = page(productionOrderSchema).extend({
  /** How many there are in each group, for this printer. */
  counts: z.record(productionGroupSchema, z.number().int()),
});
export type ProductionPage = z.infer<typeof productionPageSchema>;

export const reportProgressRequestSchema = z
  .object({
    status: z.enum(['printing', 'printed', 'shipped', 'delivered']),
    carrier: z.string().trim().min(1).max(60).optional(),
    trackingCode: z.string().trim().min(1).max(100).optional(),
    trackingUrl: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
  })
  .refine(
    ({ status, carrier, trackingCode, trackingUrl }) =>
      status === 'shipped' || !(carrier ?? trackingCode ?? trackingUrl),
    { path: ['trackingCode'], message: 'belongs to shipped' },
  );
export type ReportProgressRequest = z.infer<typeof reportProgressRequestSchema>;

export const assignPrinterRequestSchema = z.object({ provider: printProviderSchema });
export type AssignPrinterRequest = z.infer<typeof assignPrinterRequestSchema>;

/** The files to print with, behind a short-lived address. */
export const printPackageSchema = z.strictObject({ url: z.url() });
export type PrintPackage = z.infer<typeof printPackageSchema>;
