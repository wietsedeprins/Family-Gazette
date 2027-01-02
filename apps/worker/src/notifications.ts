import type { Prisma, PrismaClient } from '@fgos/database';
import {
  defaultNotificationPreferences,
  type FamilyPermission,
  type FamilyRole,
  hasFamilyPermission,
  mayRing,
  type NotificationKind,
  publishedEditionStatuses,
  ringingHours,
} from '@fgos/domain';
import { oneLine, type PushProvider } from '@fgos/integrations';

export interface NotificationServices {
  database: PrismaClient;
  /** Nothing when notifications from the server are off. */
  push: PushProvider | undefined;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const BATCH = 200;
/** What happened at night is told in the morning. What is older than this is no news. */
const NEWS_HOURS = 24 - ringingHours.until + ringingHours.from + 2;
/** Whoever has the chat open reads a message within this time, and needs no bell. */
const CHAT_GRACE = 20_000;
/** Expo knows after a quarter of an hour what became of a message, and forgets it after a day. */
const RECEIPT_AFTER = 15 * MINUTE;
const RECEIPT_UNTIL = 24 * HOUR;
const RECEIPTS = 1_000;

const liveSession = (now: Date) =>
  ({ revokedAt: null, expiresAt: { gt: now } }) satisfies Prisma.SessionWhereInput;

/** What one family has to tell, with only what the phone may show: never a text that was written. */
const familyFields = (since: Date, until: Date, now: Date) =>
  ({
    id: true,
    name: true,
    timezone: true,
    messages: {
      where: { status: 'submitted', submittedAt: { gt: since, lte: now } },
      orderBy: { submittedAt: 'asc' },
      select: {
        id: true,
        authorId: true,
        submittedAt: true,
        users: { select: { displayName: true } },
      },
    },
    chatRoom: {
      select: {
        chatMessages: {
          where: { deletedAt: null, createdAt: { gt: since, lte: until } },
          orderBy: { sequence: 'asc' },
          select: {
            authorId: true,
            sequence: true,
            createdAt: true,
            users: { select: { displayName: true } },
          },
        },
        chatRoomMembers: { select: { userId: true, lastReadSequence: true } },
      },
    },
    editions: {
      where: {
        status: { in: [...publishedEditionStatuses] },
        OR: [
          { generatedDocuments: { some: madeSince(since, now) } },
          { printOrders: { some: { shippedAt: { gt: since, lte: now } } } },
        ],
      },
      select: {
        id: true,
        publicationType: true,
        approvedBy: true,
        recipients: { select: { displayName: true } },
        generatedDocuments: { where: madeSince(since, now), select: { createdAt: true }, take: 1 },
        printOrders: {
          where: { shippedAt: { gt: since, lte: now } },
          select: { id: true, shippedAt: true, recipients: { select: { displayName: true } } },
        },
      },
    },
    familyMembers: {
      where: { status: 'active', users: hasPhone(now) },
      select: {
        userId: true,
        role: true,
        joinedAt: true,
        createdAt: true,
        users: {
          select: {
            notificationPreference: true,
            sessions: {
              where: { ...liveSession(now), pushDevice: { isNot: null } },
              select: { id: true, pushDevice: { select: { token: true, createdAt: true } } },
            },
          },
        },
      },
    },
  }) satisfies Prisma.FamilySelect;
type FamilyRow = Prisma.FamilyGetPayload<{ select: ReturnType<typeof familyFields> }>;
type MemberRow = FamilyRow['familyMembers'][number];

const madeSince = (since: Date, now: Date) =>
  ({
    documentType: 'digital_pdf',
    createdAt: { gt: since, lte: now },
  }) satisfies Prisma.GeneratedDocumentWhereInput;

const hasPhone = (now: Date) =>
  ({
    status: 'active',
    sessions: { some: { ...liveSession(now), pushDevice: { isNot: null } } },
  }) satisfies Prisma.UserWhereInput;

/** One ring on the phone. It can be about more than one thing. */
interface Ring {
  kind: NotificationKind;
  /** Ids that say what it is about, so nobody hears the same thing twice. */
  subjects: string[];
  title: string;
  body: string;
  editionId?: string;
}

/** Tells phones what is new in the families of their owners. */
export async function sendNotifications(
  { database, push }: NotificationServices,
  now = new Date(),
): Promise<void> {
  if (!push) return;
  const since = new Date(now.getTime() - NEWS_HOURS * HOUR);
  const until = new Date(now.getTime() - CHAT_GRACE);
  let failure: unknown;
  let after: string | undefined;
  for (;;) {
    const families: FamilyRow[] = await database.family.findMany({
      where: {
        status: 'active',
        tenants: { status: 'active' },
        familyMembers: { some: { status: 'active', users: hasPhone(now) } },
        ...(after && { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: BATCH,
      select: familyFields(since, until, now),
    });
    for (const family of families) {
      if (!mayRing(family.timezone, now)) continue;
      await ringFamily(database, push, family).catch((error: unknown) => {
        failure ??= error;
      });
    }
    after = families.at(-1)?.id;
    if (families.length < BATCH) break;
  }
  if (failure) throw failure;
}

async function ringFamily(
  database: PrismaClient,
  push: PushProvider,
  family: FamilyRow,
): Promise<void> {
  const listening = family.familyMembers.flatMap((member) => {
    const subjects = ringsFor(family, member).flatMap((ring) => ring.subjects);
    return subjects.length > 0 ? [{ member, subjects }] : [];
  });
  if (listening.length === 0) return;
  const told = await database.pushNotification.findMany({
    where: {
      OR: listening.map(({ member: { userId }, subjects }) => ({
        userId,
        subject: { in: subjects },
      })),
    },
    select: { userId: true, subject: true },
  });
  const heard = new Set(told.map(({ userId, subject }) => `${userId} ${subject}`));

  const ringing: { userId: string; sessionId: string; token: string; ring: Ring }[] = [];
  for (const { member } of listening) {
    const { userId } = member;
    for (const ring of ringsFor(family, member, (subject) => !heard.has(`${userId} ${subject}`))) {
      // Whoever writes this down first is the one that rings.
      const claimed = await database.pushNotification.createManyAndReturn({
        data: ring.subjects.map((subject) => ({ userId, subject })),
        skipDuplicates: true,
        select: { subject: true },
      });
      if (claimed.length === 0) continue;
      ring.subjects = claimed.map(({ subject }) => subject);
      for (const { id: sessionId, pushDevice } of member.users.sessions) {
        if (pushDevice) ringing.push({ userId, sessionId, token: pushDevice.token, ring });
      }
    }
  }
  if (ringing.length === 0) return;

  const tickets = await push.send(
    ringing.map(({ token, ring: { kind, title, body, editionId } }) => ({
      to: token,
      title,
      body,
      data: { kind, familyId: family.id, ...(editionId && { editionId }) },
    })),
  );
  const reached = new Set<Ring>();
  const missed = new Map<Ring, string>();
  const accepted: Prisma.PushTicketCreateManyInput[] = [];
  const gone: string[] = [];
  let refused = 0;
  ringing.forEach(({ userId, sessionId, ring }, at) => {
    const ticket = tickets[at] ?? { status: 'retry' };
    if (ticket.status === 'retry') missed.set(ring, userId);
    else reached.add(ring);
    if (ticket.status === 'accepted') accepted.push({ id: ticket.id, sessionId });
    if (ticket.status === 'gone') gone.push(sessionId);
    if (ticket.status === 'refused') refused++;
  });
  await database.pushTicket.createMany({ data: accepted, skipDuplicates: true });
  await database.pushDevice.deleteMany({ where: { sessionId: { in: gone } } });
  // The next round tries again, unless another phone of the same person rang already.
  const again = [...missed].filter(([ring]) => !reached.has(ring));
  for (const [{ subjects }, userId] of again) {
    await database.pushNotification.deleteMany({ where: { userId, subject: { in: subjects } } });
  }
  if (again.length > 0) throw new Error('The push service did not take every notification.');
  if (refused > 0) throw new Error('The push service refused a notification.');
}

const may = (role: string, permission: FamilyPermission) =>
  hasFamilyPermission(role as FamilyRole, permission);

/** 'Lotte', 'Lotte en Karim', 'Lotte en 2 anderen'. */
function namesOf(authors: readonly { authorId: string; users: { displayName: string } }[]): {
  text: string;
  several: boolean;
} {
  const names = [
    ...new Map(
      authors.map(({ authorId, users }) => [authorId, oneLine(users.displayName)]),
    ).values(),
  ];
  const [first = '', second] = names;
  if (second === undefined) return { text: first, several: false };
  const text =
    names.length === 2 ? `${first} en ${second}` : `${first} en ${names.length - 1} anderen`;
  return { text, several: true };
}

/** What this person wants to hear, may see, and did not hear yet. */
function ringsFor(
  family: FamilyRow,
  { userId, role, joinedAt, createdAt, users }: MemberRow,
  isNew: (subject: string) => boolean = () => true,
): Ring[] {
  const wishes = users.notificationPreference ?? defaultNotificationPreferences;
  // Not what happened before they came, before this phone was there, or before they chose again.
  const from = Math.max(
    (joinedAt ?? createdAt).getTime(),
    Math.min(...users.sessions.map(({ pushDevice }) => pushDevice?.createdAt.getTime() ?? 0)),
    users.notificationPreference?.updatedAt.getTime() ?? 0,
  );
  const isRecent = (moment: Date | null) => moment !== null && moment.getTime() >= from;
  const familyName = oneLine(family.name);
  const rings: Ring[] = [];

  if (wishes.messages && may(role, 'messages:read')) {
    const fresh = family.messages.filter(
      ({ id, authorId, submittedAt }) =>
        authorId !== userId && isRecent(submittedAt) && isNew(`message:${id}`),
    );
    if (fresh.length > 0) {
      const names = namesOf(fresh);
      rings.push({
        kind: 'messages',
        subjects: fresh.map(({ id }) => `message:${id}`),
        ...(fresh.length === 1
          ? { title: `${names.text} hing iets aan de waslijn`, body: familyName }
          : {
              title: `${fresh.length} nieuwe berichten aan de waslijn`,
              body: `Van ${names.text}, bij ${familyName}`,
            }),
      });
    }
  }

  const room = family.chatRoom;
  if (room && wishes.chat && may(role, 'chat:read')) {
    const lastRead =
      room.chatRoomMembers.find((member) => member.userId === userId)?.lastReadSequence ?? 0;
    // One ring until the chat is opened again, however much is said.
    const subject = `chat:${family.id}:${lastRead}`;
    const unread = room.chatMessages.filter(
      (message) =>
        message.authorId !== userId && message.sequence > lastRead && isRecent(message.createdAt),
    );
    if (unread.length > 0 && isNew(subject)) {
      const { text, several } = namesOf(unread);
      rings.push({
        kind: 'chat',
        subjects: [subject],
        title: `${text} ${several ? 'schreven' : 'schreef'} in de chat`,
        body: familyName,
      });
    }
  }

  if (wishes.gazette && may(role, 'editions:read')) {
    for (const edition of family.editions) {
      const { id: editionId, publicationType, approvedBy, recipients } = edition;
      const paper = publicationType === 'yearbook' ? 'Het jaarboek' : 'De krant';
      const made = edition.generatedDocuments.some((document) => isRecent(document.createdAt));
      // Whoever let it be made is looking at it.
      if (made && approvedBy !== userId && isNew(`edition:${editionId}`)) {
        rings.push({
          kind: 'gazette',
          subjects: [`edition:${editionId}`],
          title: `${paper} voor ${oneLine(recipients.displayName)} is klaar`,
          body: 'In de kiosk kun je al bladeren.',
          editionId,
        });
      }
      for (const { id, shippedAt, recipients: reader } of edition.printOrders) {
        if (!isRecent(shippedAt) || !isNew(`shipped:${id}`)) continue;
        rings.push({
          kind: 'gazette',
          subjects: [`shipped:${id}`],
          title: `${paper} voor ${oneLine(reader.displayName)} is onderweg`,
          body: 'Straks in de brievenbus.',
          editionId,
        });
      }
    }
  }
  return rings;
}

/** Forgets phones that took the app away, as the push service asks. */
export async function readReceipts(
  { database, push }: NotificationServices,
  now = new Date(),
): Promise<void> {
  await database.pushTicket.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - RECEIPT_UNTIL) } },
  });
  if (!push) return;
  const tickets = await database.pushTicket.findMany({
    where: { createdAt: { lt: new Date(now.getTime() - RECEIPT_AFTER) } },
    orderBy: { createdAt: 'asc' },
    take: RECEIPTS,
    select: { id: true, sessionId: true },
  });
  if (tickets.length === 0) return;
  const receipts = await push.receipts(tickets.map(({ id }) => id));
  const gone = tickets.filter(({ id }) => receipts.get(id) === 'gone');
  await database.pushDevice.deleteMany({
    where: { sessionId: { in: gone.map(({ sessionId }) => sessionId) } },
  });
  await database.pushTicket.deleteMany({ where: { id: { in: [...receipts.keys()] } } });
}
