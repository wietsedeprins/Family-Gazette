import { dataExportFolder } from '@fgos/domain';
import { DAY, type PrivacyServices } from './data-export.js';

/** Removes what was kept long enough. docs/PRIVACY.md gives the reason for each period. */
export async function applyRetention(
  { database, storage, periods }: PrivacyServices,
  now = new Date(),
): Promise<void> {
  const before = (days: number) => new Date(now.getTime() - days * DAY);
  const deleted = before(periods.RETENTION_DELETED_DAYS);
  const sessions = before(periods.RETENTION_SESSION_DAYS);
  const invitations = { expiresAt: { lt: before(periods.RETENTION_INVITATION_DAYS) } };
  const logs = before(periods.RETENTION_LOG_DAYS);

  const parts: (() => Promise<unknown>)[] = [
    async () => {
      const expired = await database.dataRequest.findMany({
        where: { status: 'ready', expiresAt: { lt: now } },
        select: { id: true },
      });
      for (const { id } of expired) {
        // First the file: when that fails, the next round finds the request again.
        await storage.removeFolder(dataExportFolder(id));
        await database.dataRequest.updateMany({
          where: { id, status: 'ready' },
          data: { status: 'expired', storageKey: null },
        });
      }
    },
    // Versions of a gazette that were thrown away. Nothing that was approved is among them.
    async () => {
      const editions = await database.edition.findMany({
        where: {
          status: 'cancelled',
          approvedAt: null,
          updatedAt: { lt: deleted },
          printOrders: { none: {} },
        },
        select: { id: true },
        take: 500,
      });
      for (const { id } of editions) {
        await storage.removeFolder(`editions/${id}/`);
        await database.edition.delete({ where: { id } });
      }
    },
    // A message that is in a gazette stays as an empty place. Its photos are in the gazette.
    () =>
      database.message.deleteMany({
        where: { deletedAt: { lt: deleted }, editionMessages: { none: {} } },
      }),
    () =>
      database.messageTranslation.deleteMany({
        where: { messages: { deletedAt: { lt: deleted } } },
      }),
    () => database.messageMedia.deleteMany({ where: { messages: { deletedAt: { lt: deleted } } } }),
    () =>
      database.message.updateMany({
        where: { deletedAt: { lt: deleted }, body: { not: '' } },
        data: { body: '' },
      }),
    () => database.chatReport.deleteMany({ where: { resolvedAt: { lt: deleted } } }),
    // Not while somebody still has to look at a report. The photos go with the unused ones.
    () =>
      database.chatMessage.updateMany({
        where: {
          deletedAt: { lt: deleted },
          chatReports: { none: {} },
          OR: [{ body: { not: '' } }, { attachmentMediaId: { not: null } }],
        },
        data: { body: '', attachmentMediaId: null },
      }),
    () =>
      database.session.deleteMany({
        where: { OR: [{ expiresAt: { lt: sessions } }, { revokedAt: { lt: sessions } }] },
      }),
    // A link that no longer works is of no use to anybody.
    () =>
      database.accountToken.deleteMany({
        where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] },
      }),
    () => database.closingReminder.deleteMany({ where: { closesOn: { lt: deleted } } }),
    () => database.pushNotification.deleteMany({ where: { createdAt: { lt: deleted } } }),
    () =>
      database.visitEvent.deleteMany({
        where: { createdAt: { lt: before(periods.RETENTION_STATISTICS_DAYS) } },
      }),
    () => database.invitation.deleteMany({ where: invitations }),
    () => database.residentLinkInvitation.deleteMany({ where: invitations }),
    () => database.withdrawal.deleteMany({ where: { receivedAt: { lt: logs } } }),
    () => database.auditLog.deleteMany({ where: { createdAt: { lt: logs } } }),
    () => database.supportAccess.deleteMany({ where: { createdAt: { lt: logs } } }),
    () => database.providerCall.deleteMany({ where: { startedAt: { lt: logs } } }),
    () => database.webhookEvent.deleteMany({ where: { receivedAt: { lt: logs } } }),
    () => database.dataRequest.deleteMany({ where: { completedAt: { lt: logs } } }),
  ];
  let failure: unknown;
  for (const part of parts) {
    await part().catch((error: unknown) => {
      failure ??= error;
    });
  }
  if (failure) throw failure;
}
