import type {
  AdminAccount,
  AdminEdition,
  AdminFamily,
  AdminOverview,
  AdminPerson,
  AdminSubscription,
  AuditLog,
  StartSupportRequest,
  SupportAccess,
} from './admin.js';
import { formatMoney, fullDay, intervalTexts } from './billing-forms.js';
import { describeEdition, editionName } from './edition-forms.js';
import { editionSchema } from './editions.js';

/** Dutch texts of the key cabinet: what the people of the company see. */
const timeZone = 'Europe/Brussels';
const counted = (count: number, one: string, more: string) =>
  `${count} ${count === 1 ? one : more}`;
/** A status that came later than this text still shows, as it is. */
const known = (texts: Record<string, string>, status: string) => texts[status] ?? status;

const clock = new Intl.DateTimeFormat('nl-BE', { hour: 'numeric', minute: '2-digit', timeZone });
const date = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'long', timeZone });
/** '11.05' */
export const clockTime = (moment: string): string =>
  clock.format(new Date(moment)).replace(':', '.');
/** '2 januari, 11.05 uur' */
export const dayAndTime = (moment: string): string =>
  `${date.format(new Date(moment))}, ${clockTime(moment)} uur`;
/** '2 januari, van 10.12 tot 10.40 uur' */
export function timeSpan({ startedAt, endsAt }: Pick<SupportAccess, 'startedAt' | 'endsAt'>) {
  const [from, until] = [date.format(new Date(startedAt)), date.format(new Date(endsAt))];
  return from === until
    ? `${from}, van ${clockTime(startedAt)} tot ${clockTime(endsAt)} uur`
    : `${dayAndTime(startedAt)} tot ${dayAndTime(endsAt)}`;
}

export function greeting(now = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(now),
  );
  if (hour < 6) return 'Goeienacht';
  if (hour < 12) return 'Goeiemorgen';
  return hour < 18 ? 'Goeiemiddag' : 'Goeienavond';
}

export type AdminKey = keyof AdminOverview['counts'];
export const adminKeyNames: Record<AdminKey, string> = {
  people: 'Mensen',
  families: 'Families',
  accounts: 'Accounts',
  editions: 'Kranten',
  printOrders: 'Bestellingen',
  subscriptions: 'Abonnementen',
  auditLogs: 'Logboek',
};

export type AdminTask = keyof AdminOverview['attention'];
const tasks: Record<AdminTask, readonly [one: string, more: string, text: string]> = {
  failedPrintOrders: [
    'bestelling zit vast',
    'bestellingen zitten vast',
    'De drukker antwoordt niet of weigert ze',
  ],
  failedEditions: [
    'krant is mislukt',
    'kranten zijn mislukt',
    'Het opmaken of drukklaar maken stopte',
  ],
  openPayments: [
    'betaling blijft open',
    'betalingen blijven open',
    'Al langer dan een dag. Kijk bij de betaalpartner',
  ],
  pastDueSubscriptions: [
    'abonnement is niet betaald',
    'abonnementen zijn niet betaald',
    'De laatste betaling lukte niet',
  ],
  scheduledDeletions: [
    'iemand wil weg',
    'mensen willen weg',
    'Hun gegevens verdwijnen op de dag die erbij staat',
  ],
  failedExports: [
    'gegevensbestand is mislukt',
    'gegevensbestanden zijn mislukt',
    'Wie erop wacht, kan het opnieuw vragen',
  ],
};
/** What a person has to look at. Nothing when all goes well. */
export function adminTasks(attention: AdminOverview['attention']) {
  return (Object.keys(tasks) as AdminTask[])
    .filter((task) => attention[task] > 0)
    .map((task) => {
      const [one, more, text] = tasks[task];
      const count = attention[task];
      const title = task === 'scheduledDeletions' && count === 1 ? 'Iemand wil weg' : undefined;
      return { task, title: title ?? counted(count, one, more), text };
    });
}

const queueNames: Record<string, string> = {
  media: 'Foto’s',
  assistance: 'Vertalingen',
  publication: 'Kranten',
  'print-orders': 'Drukwerk',
  billing: 'Betalingen',
  'data-requests': 'Gegevens',
  reminders: 'Herinneringen',
  notifications: 'Meldingen op de telefoon',
};
export function describeQueue(queue: NonNullable<AdminOverview['queues']>[number]) {
  const { name, waiting, active, failed } = queue;
  return {
    name: known(queueNames, name),
    text:
      failed > 0
        ? `${failed} vast`
        : active > 0
          ? `${active} bezig`
          : waiting === 1
            ? '1 wacht'
            : `${waiting} wachten`,
    stuck: failed > 0,
  };
}

/** One line of a list, whatever the list is about. */
export interface AdminRow {
  title: string;
  /** Short, and only when it is not the usual. */
  state?: string | undefined;
  facts: string[];
}
const unusual = (texts: Record<string, string>, status: string) =>
  status === 'active' ? undefined : known(texts, status);

const personStates = {
  pending: 'Nog niet begonnen',
  disabled: 'Uitgeschakeld',
  deleted: 'Verwijderd',
};
export const describePerson = (person: AdminPerson): AdminRow => ({
  title: person.displayName,
  state: person.deletionScheduledFor
    ? `Verdwijnt op ${fullDay(person.deletionScheduledFor)}`
    : unusual(personStates, person.status),
  facts: [
    person.email,
    counted(person.families, 'familie', 'families'),
    `sinds ${fullDay(person.createdAt)}`,
  ],
});

const accountTypes: Record<AdminAccount['type'], string> = {
  consumer: 'Familie-account',
  care_organization: 'Woonzorgorganisatie',
  platform: 'Family Gazette',
};
export const describeAccount = (account: AdminAccount): AdminRow => ({
  title: account.name,
  state: unusual({ suspended: 'Geblokkeerd', closed: 'Gesloten' }, account.status),
  facts: [
    accountTypes[account.type],
    counted(account.members, 'beheerder of medewerker', 'beheerders en medewerkers'),
    counted(account.families, 'familie', 'families'),
    `sinds ${fullDay(account.createdAt)}`,
  ],
});

const familyStates = { paused: 'Gepauzeerd', archived: 'Opgeheven' };
export const describeAdminFamily = (family: AdminFamily): AdminRow => ({
  title: family.name,
  state: unusual(familyStates, family.status),
  facts: [
    `account ${family.accountName}`,
    counted(family.members, 'lid', 'leden'),
    counted(family.recipients, 'lezer van de krant', 'lezers van de krant'),
    family.planCode ? `abonnement ${family.planCode}` : 'geen abonnement',
    `sinds ${fullDay(family.createdAt)}`,
  ],
});

export function describeAdminEdition(edition: AdminEdition): AdminRow {
  const status = editionSchema.shape.status.safeParse(edition.status);
  return {
    title: `${editionName(edition)}, ${edition.familyName}`,
    state: status.success ? describeEdition({ status: status.data }).label : edition.status,
    facts: [
      `versie ${edition.version}`,
      `gemaakt op ${fullDay(edition.createdAt)}`,
      ...(edition.failure ? [`reden: ${edition.failure}`] : []),
    ],
  };
}

const subscriptionStates = {
  trialing: 'Proefperiode',
  past_due: 'Niet betaald',
  paused: 'Gepauzeerd',
  cancelled: 'Gestopt',
  expired: 'Afgelopen',
};
export const describeAdminSubscription = (subscription: AdminSubscription): AdminRow => {
  const { interval, amountMinor, currency, currentPeriodEnd: end } = subscription;
  const price = formatMoney(amountMinor, currency);
  return {
    title: `${subscription.planCode}, ${subscription.familyName ?? 'zonder familie'}`,
    state: unusual(subscriptionStates, subscription.status),
    facts: [
      interval === 'once' ? 'cadeau' : `${price} ${intervalTexts[interval]}`,
      `${subscription.cancelAtPeriodEnd ? 'stopt op' : 'tot'} ${fullDay(end)}`,
    ],
  };
};

/** The log keeps the words of the system, so that a line means the same in every language. */
export const describeLog = (log: AuditLog): AdminRow => ({
  title: log.action,
  facts: [
    dayAndTime(log.createdAt),
    log.actorName ?? 'het systeem',
    ...(log.accountName ? [log.accountName] : []),
    `${log.resourceType} ${log.resourceId}`,
    ...Object.entries(log.metadata).map(([name, value]) => `${name}: ${value}`),
  ],
});

const spans: Record<StartSupportRequest['minutes'], string> = {
  30: '30 minuten',
  60: '1 uur',
  240: '4 uur',
};
export const supportSpans = ([30, 60, 240] as const).map((minutes) => ({
  value: String(minutes),
  label: spans[minutes],
}));
export const supportErrors = {
  reason: 'Schrijf in een zin waarom je meekijkt. De familie leest dit.',
  minutes: 'Kies hoelang je nodig hebt.',
};
export const supportProblems: Record<number, string> = {
  403: 'Alleen wie het platform beheert, kan dit.',
  404: 'Deze familie is er niet meer.',
  409: 'Je hebt deze sleutel al. Ga verder bij de geleende sleutels.',
};
