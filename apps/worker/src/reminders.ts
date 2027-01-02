import { messagesForClosing, type Prisma, type PrismaClient } from '@fgos/database';
import {
  type Closing,
  closingNoticeDays,
  closingOf,
  type FamilyRole,
  familyRoles,
  hasFamilyPermission,
  todayIn,
} from '@fgos/domain';
import { type EmailProvider, letter, oneLine } from '@fgos/integrations';

export interface ReminderServices {
  database: PrismaClient;
  email: EmailProvider;
  appUrl: string;
}

/** Nobody wants a mail from a newspaper at night. */
const firstHour = 9;
const lastHour = 19;
const BATCH = 200;

const writers = familyRoles.filter((role: FamilyRole) =>
  hasFamilyPermission(role, 'messages:write'),
);

const familyFields = {
  id: true,
  name: true,
  timezone: true,
  closingDay: true,
  recipients: { where: { status: 'active' }, select: { displayName: true }, take: 2 },
  residentFamilyLinks: {
    where: { status: 'active', recipients: { status: 'active' } },
    select: { recipients: { select: { displayName: true } } },
    take: 2,
  },
} satisfies Prisma.FamilySelect;
type FamilyRow = Prisma.FamilyGetPayload<{ select: typeof familyFields }>;

const hourIn = (timeZone: string, now: Date) =>
  Number(
    new Intl.DateTimeFormat('en', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now),
  );

const when = (daysLeft: number) =>
  daysLeft === 0 ? 'vandaag' : daysLeft === 1 ? 'morgen' : `over ${daysLeft} dagen`;

/** Tells who did not write yet that the gazette is about to close. */
export async function remindOfClosing(services: ReminderServices, now = new Date()): Promise<void> {
  let failure: unknown;
  let after: string | undefined;
  for (;;) {
    const families: FamilyRow[] = await services.database.family.findMany({
      where: {
        status: 'active',
        closingDay: { not: null },
        tenants: { status: 'active' },
        ...(after && { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: BATCH,
      select: familyFields,
    });
    for (const family of families) {
      await remindFamily(services, family, now).catch((error: unknown) => {
        failure ??= error;
      });
    }
    after = families.at(-1)?.id;
    if (families.length < BATCH) break;
  }
  if (failure) throw failure;
}

async function remindFamily(
  services: ReminderServices,
  family: FamilyRow,
  now: Date,
): Promise<void> {
  const { database, email, appUrl } = services;
  const { id: familyId, timezone, closingDay } = family;
  const hour = hourIn(timezone, now);
  if (closingDay === null || hour < firstHour || hour > lastHour) return;
  const closing = closingOf(closingDay, todayIn(timezone, now));
  if (closing.daysLeft > closingNoticeDays) return;
  const readers = [
    ...family.recipients,
    ...family.residentFamilyLinks.map(({ recipients }) => recipients),
  ];
  // Nobody gets a gazette, so there is nothing to be in time for.
  const [reader, another] = readers;
  if (!reader) return;

  const closesOn = new Date(closing.closesOn);
  const members = await database.familyMember.findMany({
    where: {
      familyId,
      status: 'active',
      closingMail: true,
      role: { in: writers },
      // Only to an address of which we know that it is theirs.
      users: {
        status: 'active',
        emailVerifiedAt: { not: null },
        closingReminders: { none: { familyId, closesOn } },
      },
    },
    select: { userId: true, users: { select: { email: true } } },
  });
  if (members.length === 0) return;
  const written = await messagesForClosing(database, familyId, closing);
  const waiting = [...written.values()].reduce((total, count) => total + count, 0);
  const name = oneLine(another ? family.name : reader.displayName);
  let failure: unknown;
  for (const { userId, users } of members) {
    // Whoever wrote already did what we would ask.
    if (written.has(userId)) continue;
    const key = { familyId, userId, closesOn };
    // Whoever writes this down first is the one that sends it.
    const { count } = await database.closingReminder.createMany({
      data: [key],
      skipDuplicates: true,
    });
    if (count === 0) continue;
    try {
      await email.send(reminder({ to: users.email, name, familyId, closing, waiting, appUrl }));
    } catch (error) {
      await database.closingReminder.deleteMany({ where: key });
      failure ??= error;
    }
  }
  if (failure) throw failure;
}

function reminder(about: {
  to: string;
  name: string;
  familyId: string;
  closing: Closing;
  waiting: number;
  appUrl: string;
}) {
  const { to, name, familyId, closing, waiting, appUrl } = about;
  const title = `De krant van ${name} sluit ${when(closing.daysLeft)}`;
  const line =
    waiting === 0
      ? 'De waslijn is nog leeg.'
      : waiting === 1
        ? 'Er hangt al één bericht aan de waslijn.'
        : `Er hangen al ${waiting} berichten aan de waslijn.`;
  return letter({
    to,
    subject: title,
    heading: title,
    intro: `${line} Hang er ook iets van jou bij. Eén foto of één zin is al nieuws.`,
    action: 'Schrijf iets',
    link: `${appUrl.replace(/\/$/, '')}/families/${familyId}/berichten/nieuw`,
    closing: 'Liever geen seintje meer? Dat zet je uit bij je familie op de website.',
  });
}
