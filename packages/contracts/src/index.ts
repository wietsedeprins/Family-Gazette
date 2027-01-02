import { z } from 'zod';

export * from './admin.js';
export * from './admin-forms.js';
export * from './assistance.js';
export * from './assistance-forms.js';
export * from './edition-forms.js';
export * from './birthdays.js';
export * from './birthday-forms.js';
export * from './billing.js';
export * from './billing-forms.js';
export * from './chat.js';
export * from './chat-feed.js';
export * from './chat-forms.js';
export * from './contact.js';
export * from './content.js';
export * from './content-forms.js';
export * from './editions.js';
export * from './families.js';
export * from './forms.js';
export * from './identity.js';
export * from './notifications.js';
export * from './notification-forms.js';
export * from './organization-forms.js';
export * from './photo-crop.js';
export * from './photo-edit.js';
export * from './organizations.js';
export * from './print-forms.js';
export * from './printing.js';
export * from './privacy.js';
export * from './privacy-forms.js';
export * from './statistics.js';
export * from './statistics-forms.js';
export * from './tenancy.js';
export * from './withdrawals.js';

export const dependencyStatusSchema = z.enum(['up', 'down']);
export type DependencyStatus = z.infer<typeof dependencyStatusSchema>;

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  dependencies: z.object({
    database: dependencyStatusSchema,
    redis: dependencyStatusSchema,
  }),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    correlationId: z.string(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
