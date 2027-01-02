import { z } from 'zod';
import { shippingAddressSchema } from './printing.js';
import { page, pageQuerySchema, tenantRoleSchema } from './tenancy.js';

const moment = z.iso.datetime();
const count = z.number().int().min(0);

/** Every list: a name, an e-mail address or an id, and newest first. */
export const adminQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().min(1).max(254).optional(),
  status: z
    .string()
    .regex(/^[a-z_]{1,40}$/)
    .optional(),
});
export type AdminQuery = z.infer<typeof adminQuerySchema>;

export const adminOverviewSchema = z.strictObject({
  counts: z.strictObject({
    people: count,
    families: count,
    accounts: count,
    editions: count,
    /** On their way, so without what was delivered or cancelled. */
    printOrders: count,
    subscriptions: count,
    /** Lines in the log of the last 24 hours. */
    auditLogs: count,
  }),
  attention: z.strictObject({
    failedPrintOrders: count,
    failedEditions: count,
    /** Open for more than a day, so the payment company and we may not agree. */
    openPayments: count,
    pastDueSubscriptions: count,
    scheduledDeletions: count,
    failedExports: count,
  }),
  /** Null when Redis does not answer. */
  queues: z
    .array(
      z.strictObject({
        name: z.string(),
        waiting: count,
        active: count,
        /** Work that used up its attempts in the last week. */
        failed: count,
      }),
    )
    .nullable(),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;

export const adminPersonSchema = z.strictObject({
  id: z.uuid(),
  displayName: z.string(),
  /** With most of it hidden. Searching for the whole address works. */
  email: z.string(),
  status: z.enum(['active', 'pending', 'disabled', 'deleted']),
  families: count,
  createdAt: moment,
  deletionScheduledFor: moment.nullable(),
});
export type AdminPerson = z.infer<typeof adminPersonSchema>;
export const adminPersonPageSchema = page(adminPersonSchema);
export type AdminPersonPage = z.infer<typeof adminPersonPageSchema>;

export const adminAccountSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  type: z.enum(['consumer', 'care_organization', 'platform']),
  status: z.enum(['active', 'suspended', 'closed']),
  members: count,
  families: count,
  createdAt: moment,
});
export type AdminAccount = z.infer<typeof adminAccountSchema>;
export const adminAccountPageSchema = page(adminAccountSchema);
export type AdminAccountPage = z.infer<typeof adminAccountPageSchema>;

export const adminFamilySchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  accountName: z.string(),
  status: z.enum(['active', 'paused', 'archived']),
  members: count,
  recipients: count,
  planCode: z.string().nullable(),
  createdAt: moment,
});
export type AdminFamily = z.infer<typeof adminFamilySchema>;
export const adminFamilyPageSchema = page(adminFamilySchema);
export type AdminFamilyPage = z.infer<typeof adminFamilyPageSchema>;

/** Without the title, because a family wrote that. */
export const adminEditionSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid(),
  familyName: z.string(),
  publicationType: z.enum(['gazette', 'yearbook', 'special']),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  version: z.number().int(),
  status: z.string(),
  failure: z.string().nullable(),
  createdAt: moment,
});
export type AdminEdition = z.infer<typeof adminEditionSchema>;
export const adminEditionPageSchema = page(adminEditionSchema);
export type AdminEditionPage = z.infer<typeof adminEditionPageSchema>;

export const adminSubscriptionSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid().nullable(),
  familyName: z.string().nullable(),
  planCode: z.string(),
  status: z.string(),
  interval: z.enum(['month', 'year', 'once']),
  amountMinor: z.number().int(),
  currency: z.string(),
  currentPeriodEnd: moment,
  cancelAtPeriodEnd: z.boolean(),
  createdAt: moment,
});
export type AdminSubscription = z.infer<typeof adminSubscriptionSchema>;
export const adminSubscriptionPageSchema = page(adminSubscriptionSchema);
export type AdminSubscriptionPage = z.infer<typeof adminSubscriptionPageSchema>;

const logCursor = z.string().regex(/^\d{1,18}$/);
export const auditLogQuerySchema = z.object({
  cursor: logCursor.optional(),
  limit: pageQuerySchema.shape.limit,
  /** An action such as `support.started`, or its first part. */
  action: z
    .string()
    .regex(/^[a-z_]+(\.[a-z_]+)?$/)
    .max(80)
    .optional(),
  tenantId: z.uuid().optional(),
  actorId: z.uuid().optional(),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const auditLogSchema = z.strictObject({
  id: logCursor,
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string(),
  actorName: z.string().nullable(),
  accountName: z.string().nullable(),
  metadata: z.record(z.string(), z.string()),
  createdAt: moment,
});
export type AuditLog = z.infer<typeof auditLogSchema>;
export const auditLogPageSchema = z.strictObject({
  items: z.array(auditLogSchema),
  nextCursor: logCursor.nullable(),
});
export type AuditLogPage = z.infer<typeof auditLogPageSchema>;

export const startSupportRequestSchema = z.object({
  familyId: z.uuid(),
  /** The family reads this. */
  reason: z.string().trim().min(10).max(500),
  minutes: z.union([z.literal(30), z.literal(60), z.literal(240)]),
});
export type StartSupportRequest = z.infer<typeof startSupportRequestSchema>;

export const supportAccessSchema = z.strictObject({
  id: z.uuid(),
  familyId: z.uuid(),
  familyName: z.string(),
  operatorName: z.string(),
  reason: z.string(),
  startedAt: moment,
  endsAt: moment,
  active: z.boolean(),
  /** Only who borrowed the key can use it. */
  mine: z.boolean(),
});
export type SupportAccess = z.infer<typeof supportAccessSchema>;
export const supportAccessPageSchema = page(supportAccessSchema);
export type SupportAccessPage = z.infer<typeof supportAccessPageSchema>;

/** What an operator sees while the access lasts. No message, photo, chat or title is in it. */
export const supportFamilySchema = z.strictObject({
  access: supportAccessSchema,
  accountName: z.string(),
  status: z.enum(['active', 'paused', 'archived']),
  members: z.array(
    z.strictObject({
      id: z.uuid(),
      displayName: z.string(),
      email: z.string(),
      role: z.enum(['family_admin', 'editor', 'contributor', 'reader']),
      accountRole: tenantRoleSchema.nullable(),
    }),
  ),
  recipients: z.array(
    z.strictObject({
      id: z.uuid(),
      displayName: z.string(),
      address: shippingAddressSchema.nullable(),
      deliveryMode: z.enum(['print', 'digital', 'both']),
      status: z.enum(['active', 'paused', 'archived']),
    }),
  ),
  /** The newest 24 of each. */
  editions: z.array(adminEditionSchema),
  printOrders: z.array(
    z.strictObject({
      id: z.uuid(),
      number: z.number().int(),
      recipientName: z.string(),
      copies: z.number().int(),
      status: z.string(),
      failure: z.string().nullable(),
      createdAt: moment,
    }),
  ),
  subscription: adminSubscriptionSchema.nullable(),
  payments: z.array(
    z.strictObject({
      id: z.uuid(),
      purpose: z.string(),
      planName: z.string(),
      amountMinor: z.number().int(),
      currency: z.string(),
      status: z.string(),
      createdAt: moment,
    }),
  ),
});
export type SupportFamily = z.infer<typeof supportFamilySchema>;
