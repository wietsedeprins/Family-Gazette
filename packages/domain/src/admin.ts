import { ASSISTANCE_QUEUE } from './assistance.js';
import { BILLING_QUEUE } from './billing.js';
import { MEDIA_QUEUE } from './content.js';
import { NOTIFICATION_QUEUE } from './notifications.js';
import { PRINT_QUEUE } from './printing.js';
import { PUBLICATION_QUEUE } from './publication.js';
import { REMINDER_QUEUE } from './reminders.js';
import type { TenantRole, TenantType } from './tenancy.js';

/** Who runs the platform. Somebody of the printing house is an editor, and sees orders only. */
export const canAdministerPlatform = (role: TenantRole, tenantType: TenantType): boolean =>
  tenantType === 'platform' && (role === 'owner' || role === 'admin');

/** How long somebody of the company may look along with a family. The database allows no more. */
export const supportMinutes = [30, 60, 240] as const;
export type SupportMinutes = (typeof supportMinutes)[number];

export const isSupportActive = (
  access: { expiresAt: Date; endedAt: Date | null },
  now = new Date(),
): boolean => access.endedAt === null && access.expiresAt > now;

/** Why an account cannot be deleted yet: others would be left without anybody in charge. */
export const deletionBlockers = ['company', 'organization', 'account', 'family'] as const;
export type DeletionBlocker = (typeof deletionBlockers)[number];

export const DATA_QUEUE = 'data-requests';
export const EXPORT_DATA = 'export';
export interface ExportDataJob {
  requestId: string;
}

export const dataExportFolder = (requestId: string) => `data-exports/${requestId}/`;
/** The name of the last part is what somebody sees after downloading. */
export const dataExportKey = (requestId: string, attempt: string) =>
  `${dataExportFolder(requestId)}${attempt}/family-gazette.zip`;

/** What the worker works on, in the order in which it is shown. */
export const workQueues = [
  MEDIA_QUEUE,
  ASSISTANCE_QUEUE,
  PUBLICATION_QUEUE,
  PRINT_QUEUE,
  BILLING_QUEUE,
  DATA_QUEUE,
  REMINDER_QUEUE,
  NOTIFICATION_QUEUE,
] as const;
export type WorkQueue = (typeof workQueues)[number];
