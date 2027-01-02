import { planAccountDeletion, Prisma } from '@fgos/database';
import { dataExportFolder } from '@fgos/domain';
import { letter, type ObjectStorage } from '@fgos/integrations';
import { dataPage, type PrivacyServices } from './data-export.js';
import { cleanUpMedia } from './media.js';

const GONE = 'Verwijderd account';
const goneEmail = (id: string) => `${id}@deleted.invalid`;

/** Ends the accounts whose time to think it over has passed. One that fails does not stop others. */
export async function deleteDueAccounts(
  services: PrivacyServices,
  now = new Date(),
): Promise<void> {
  const due = await services.database.dataRequest.findMany({
    where: { kind: 'deletion', status: 'scheduled', scheduledFor: { lte: now } },
    orderBy: { scheduledFor: 'asc' },
    take: 50,
    select: { id: true },
  });
  let failure: unknown;
  for (const { id } of due) {
    await deleteAccount(services, id, now).catch((error: unknown) => {
      failure ??= error;
    });
  }
  // Without this the photos would stay until they are tidied up in the next hours.
  if (due.length > 0) await cleanUpMedia(services, now);
  if (failure) throw failure;
}

export async function deleteAccount(
  { database, storage, email, appUrl }: PrivacyServices,
  requestId: string,
  now = new Date(),
): Promise<void> {
  const done = await database.$transaction(
    async (tx) => {
      const [request] = await tx.$queryRaw<{ user_id: string }[]>`
        SELECT user_id FROM data_requests
        WHERE id = ${requestId}::uuid AND kind = 'deletion' AND status = 'scheduled'
          AND scheduled_for <= ${now}
        FOR UPDATE`;
      if (!request) return undefined;
      const user = await tx.user.findUniqueOrThrow({ where: { id: request.user_id } });
      const { blockers, goesAlong } = await planAccountDeletion(tx, user.id);
      // Meanwhile somebody joined, for example. The person has to look at it first.
      if (blockers.length > 0) {
        await finish(tx, requestId, 'failed', now);
        return { to: user.email, deleted: false };
      }
      for (const { id } of goesAlong) await deleteAlong(tx, storage, id);
      await forgetPerson(tx, storage, { id: user.id, email: user.email }, now);
      await finish(tx, requestId, 'done', now);
      await tx.auditLog.create({
        data: {
          action: 'account.deleted',
          resourceType: 'user',
          resourceId: user.id,
          metadata: { accounts: String(goesAlong.length) },
        },
      });
      return { to: user.email, deleted: true };
    },
    { timeout: 10 * 60_000, maxWait: 10_000 },
  );
  if (!done) return;
  await email
    .send(
      letter(
        done.deleted
          ? {
              to: done.to,
              subject: 'Je account is verwijderd',
              heading: 'Je account is verwijderd',
              intro:
                'Je naam, je adres, je chatberichten en wat nog niet in een krant stond zijn weg. Kranten die al gemaakt waren, blijven van de familie.',
              action: 'Naar Family Gazette',
              link: appUrl,
              closing: 'Dit is de laatste mail die je van ons krijgt. Bedankt om mee te schrijven.',
            }
          : {
              to: done.to,
              subject: 'Je account kon nog niet weg',
              heading: 'Je account kon nog niet weg',
              intro:
                'Er zijn nog anderen die zonder jou niemand hebben die beslist. Geef eerst iemand anders jouw rol. Daarna kun je het opnieuw vragen.',
              action: 'Bekijk wat er nog moet gebeuren',
              link: dataPage(appUrl),
              closing: 'Tot dan verandert er niets.',
            },
      ),
    )
    .catch(() => undefined);
}

const finish = (
  tx: Prisma.TransactionClient,
  id: string,
  status: 'done' | 'failed',
  completedAt: Date,
) => tx.dataRequest.update({ where: { id }, data: { status, completedAt } });

/** An account with nobody else in it: the families, the gazettes, the photos, everything. */
async function deleteAlong(
  tx: Prisma.TransactionClient,
  storage: ObjectStorage,
  tenantId: string,
): Promise<void> {
  const where = { tenantId };
  const [media, editions, orders] = [
    await tx.mediaAsset.findMany({ where, select: { id: true } }),
    await tx.edition.findMany({ where, select: { id: true } }),
    await tx.printOrder.findMany({ where: { editions: where }, select: { id: true } }),
  ];
  // The log keeps that something happened, and no longer where. Payments stay for the tax office.
  await tx.auditLog.updateMany({ where, data: { tenantId: null } });
  await tx.edition.deleteMany({ where });
  await tx.message.deleteMany({ where });
  await tx.chatRoom.deleteMany({ where: { families: where } });
  await tx.subscription.deleteMany({ where });
  await tx.familyContribution.deleteMany({ where: { families: where } });
  await tx.tenant.delete({ where: { id: tenantId } });
  // Before the commit: when the storage fails, the rows stay and the next round tries again.
  await storage.remove(media.map(({ id }) => `uploads/${id}`));
  for (const { id } of media) await storage.removeFolder(`media/${id}/`);
  for (const { id } of editions) await storage.removeFolder(`editions/${id}/`);
  for (const { id } of orders) await storage.removeFolder(`print-orders/${id}/`);
}

/** What stays behind in families of others: the gazettes that were made, and an empty name. */
async function forgetPerson(
  tx: Prisma.TransactionClient,
  storage: ObjectStorage,
  { id: userId, email }: { id: string; email: string },
  now: Date,
): Promise<void> {
  // Pages that nobody approved yet must not bring the words back.
  const open = {
    approvedAt: null,
    editionMessages: { some: { messages: { authorId: userId } } },
  };
  await tx.editionMedia.deleteMany({
    where: { editions: open, mediaAssets: { uploadedBy: userId } },
  });
  await tx.edition.updateMany({
    where: { ...open, status: { not: 'cancelled' } },
    data: { status: 'cancelled', failure: null, updatedAt: now },
  });
  const unpublished = {
    authorId: userId,
    editionMessages: { none: { editions: { approvedAt: { not: null } } } },
  };
  await tx.messageMedia.deleteMany({ where: { messages: unpublished } });
  await tx.messageTranslation.deleteMany({ where: { messages: unpublished } });
  await tx.message.updateMany({
    where: unpublished,
    data: { body: '', status: 'deleted', deletedAt: now, scheduledFor: null, updatedAt: now },
  });
  await forgetChat(tx, userId, now);
  // A gazette keeps the photo that was printed. What was cut off goes with the next clean-up.
  await tx.mediaAsset.updateMany({
    where: { uploadedBy: userId, sourceMediaId: { not: null } },
    data: { sourceMediaId: null, edit: Prisma.DbNull },
  });

  await tx.familyMember.deleteMany({ where: { userId } });
  await tx.tenantMembership.deleteMany({ where: { userId } });
  // Their phones go along, so nothing rings there any more.
  await tx.session.deleteMany({ where: { userId } });
  await tx.accountToken.deleteMany({ where: { userId } });
  await tx.closingReminder.deleteMany({ where: { userId } });
  await tx.pushNotification.deleteMany({ where: { userId } });
  await tx.notificationPreference.deleteMany({ where: { userId } });
  await tx.invitation.deleteMany({
    where: {
      OR: [
        { email: { equals: email, mode: 'insensitive' } },
        { createdBy: userId, acceptedAt: null },
      ],
    },
  });
  await tx.residentLinkInvitation.deleteMany({
    where: {
      OR: [
        { email: { equals: email, mode: 'insensitive' } },
        { createdBy: userId, acceptedAt: null },
      ],
    },
  });
  // A present that is still wrapped keeps its words for who gets it.
  await tx.giftSubscription.updateMany({
    where: { purchaserUserId: userId, status: { in: ['redeemed', 'void'] } },
    data: { giftMessage: null, senderName: GONE, recipientName: GONE },
  });
  await tx.giftSubscription.updateMany({
    where: {
      purchaserUserId: userId,
      status: { in: ['redeemed', 'void'] },
      recipientEmail: { not: null },
    },
    data: { recipientEmail: goneEmail(userId) },
  });
  // Nothing is taken from this person's bank again. What was paid for runs until its end.
  await tx.subscription.updateMany({
    where: { paidBy: userId },
    data: { paidBy: null, providerCustomerId: null, updatedAt: now },
  });
  await tx.payment.updateMany({
    where: { payerUserId: userId, status: { not: 'pending' } },
    data: { providerCustomerId: null },
  });

  const exports = await tx.dataRequest.findMany({
    where: { userId, kind: 'export' },
    select: { id: true },
  });
  await tx.dataRequest.updateMany({
    where: { userId, kind: 'export', status: { in: ['queued', 'ready'] } },
    data: { status: 'expired', storageKey: null },
  });
  await tx.user.update({
    where: { id: userId },
    data: {
      email: goneEmail(userId),
      displayName: GONE,
      passwordHash: null,
      phone: null,
      emailVerifiedAt: null,
      status: 'deleted',
      updatedAt: now,
    },
  });
  for (const { id } of exports) await storage.removeFolder(dataExportFolder(id));
}

/** The places in the room stay, empty, and every screen hears of it at its next look. */
async function forgetChat(tx: Prisma.TransactionClient, userId: string, now: Date): Promise<void> {
  const rooms = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM chat_rooms r
    WHERE EXISTS (SELECT 1 FROM chat_messages m WHERE m.room_id = r.id AND m.author_id = ${userId}::uuid)
    ORDER BY id FOR UPDATE`;
  // What somebody reported about these words has nothing left to be about.
  await tx.chatReport.deleteMany({ where: { chatMessages: { authorId: userId } } });
  await tx.chatReport.updateMany({ where: { reporterId: userId }, data: { note: null } });
  for (const { id } of rooms) {
    await tx.$executeRaw`
      WITH changed AS (
        UPDATE chat_messages m
        SET body = '', attachment_media_id = NULL, deleted_at = ${now}, revision = n.revision
        FROM (
          SELECT m.id, r.last_revision + row_number() OVER (ORDER BY m.sequence) AS revision
          FROM chat_messages m JOIN chat_rooms r ON r.id = m.room_id
          WHERE m.room_id = ${id}::uuid AND m.author_id = ${userId}::uuid AND m.deleted_at IS NULL
        ) n
        WHERE m.id = n.id RETURNING 1
      )
      UPDATE chat_rooms SET last_revision = last_revision + (SELECT count(*) FROM changed)
      WHERE id = ${id}::uuid`;
  }
  // What was deleted earlier keeps its number, because every screen knows that already.
  await tx.chatMessage.updateMany({
    where: { authorId: userId },
    data: { body: '', attachmentMediaId: null },
  });
  await tx.chatRoomMember.deleteMany({ where: { userId } });
}
