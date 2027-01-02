import { expect, it } from 'vitest';
import {
  type AdminOverview,
  adminTasks,
  describeAccount,
  describeAdminEdition,
  describeAdminFamily,
  describeAdminSubscription,
  describeLog,
  describePerson,
  describeQueue,
  greeting,
  timeSpan,
} from './index.js';

const id = '0195d3c0-0000-7000-8000-000000000001';
const createdAt = '2027-01-02T10:12:00.000Z';

it('greets by the clock in Belgium', () => {
  const at = (time: string) => greeting(new Date(`2027-07-02T${time}:00Z`));
  expect([at('03:30'), at('04:30'), at('10:30'), at('16:30')]).toEqual([
    'Goeienacht',
    'Goeiemorgen',
    'Goeiemiddag',
    'Goeienavond',
  ]);
});

it('says how long somebody looked along, also past midnight', () => {
  expect(timeSpan({ startedAt: createdAt, endsAt: '2027-01-02T10:40:00.000Z' })).toBe(
    '2 januari, van 11.12 tot 11.40 uur',
  );
  expect(
    timeSpan({ startedAt: '2027-01-02T22:30:00.000Z', endsAt: '2027-01-02T23:30:00.000Z' }),
  ).toBe('2 januari, 23.30 uur tot 3 januari, 0.30 uur');
});

it('names only what a person has to look at', () => {
  const quiet: AdminOverview['attention'] = {
    failedPrintOrders: 0,
    failedEditions: 0,
    openPayments: 0,
    pastDueSubscriptions: 0,
    scheduledDeletions: 0,
    failedExports: 0,
  };
  expect(adminTasks(quiet)).toEqual([]);
  const titles = adminTasks({ ...quiet, failedPrintOrders: 2, openPayments: 1 });
  expect(titles.map(({ title }) => title)).toEqual([
    '2 bestellingen zitten vast',
    '1 betaling blijft open',
  ]);
  expect(adminTasks({ ...quiet, scheduledDeletions: 1 })[0]?.title).toBe('Iemand wil weg');
});

it('says what a queue does, and that it is stuck before anything else', () => {
  const queue = { name: 'print-orders', waiting: 3, active: 1, failed: 2 };
  expect(describeQueue(queue)).toEqual({ name: 'Drukwerk', text: '2 vast', stuck: true });
  expect(describeQueue({ ...queue, failed: 0 }).text).toBe('1 bezig');
  expect(describeQueue({ name: 'new', waiting: 3, active: 0, failed: 0 })).toEqual({
    name: 'new',
    text: '3 wachten',
    stuck: false,
  });
});

it('shows a state only when it is not the usual one', () => {
  const person = {
    id,
    displayName: 'Lotte',
    email: 'l•••@voorbeeld.be',
    status: 'active' as const,
    families: 1,
    createdAt,
    deletionScheduledFor: null,
  };
  expect(describePerson(person)).toEqual({
    title: 'Lotte',
    state: undefined,
    facts: ['l•••@voorbeeld.be', '1 familie', 'sinds 2 januari 2027'],
  });
  expect(describePerson({ ...person, deletionScheduledFor: createdAt }).state).toBe(
    'Verdwijnt op 2 januari 2027',
  );
  const family = {
    id,
    name: 'Familie Peeters',
    accountName: 'Peeters',
    members: 2,
    recipients: 1,
    planCode: null,
    createdAt,
  };
  expect(describeAdminFamily({ ...family, status: 'archived' })).toMatchObject({
    state: 'Opgeheven',
    facts: [
      'account Peeters',
      '2 leden',
      '1 lezer van de krant',
      'geen abonnement',
      'sinds 2 januari 2027',
    ],
  });
  expect(
    describeAccount({
      id,
      name: 'Peeters',
      type: 'consumer',
      status: 'active',
      members: 1,
      families: 2,
      createdAt,
    }).facts,
  ).toContain('1 beheerder of medewerker');
});

it('describes an edition and a subscription, also with a status it does not know', () => {
  const edition = {
    id,
    familyId: id,
    familyName: 'Familie Peeters',
    publicationType: 'gazette' as const,
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    version: 2,
    status: 'failed',
    failure: 'pages',
    createdAt,
  };
  expect(describeAdminEdition(edition)).toEqual({
    title: 'Januari 2027, Familie Peeters',
    state: 'Niet gelukt',
    facts: ['versie 2', 'gemaakt op 2 januari 2027', 'reden: pages'],
  });
  expect(describeAdminEdition({ ...edition, status: 'later' }).state).toBe('later');
  const subscription = {
    id,
    familyId: null,
    familyName: null,
    planCode: 'op-papier',
    status: 'past_due',
    interval: 'month' as const,
    amountMinor: 1295,
    currency: 'EUR',
    currentPeriodEnd: createdAt,
    cancelAtPeriodEnd: true,
    createdAt,
  };
  const row = describeAdminSubscription(subscription);
  expect(row).toMatchObject({ title: 'op-papier, zonder familie', state: 'Niet betaald' });
  expect(row.facts).toEqual([expect.stringMatching(/12,95 per maand$/), 'stopt op 2 januari 2027']);
});

it('keeps a line of the log as it was written', () => {
  const log = {
    id: '7',
    action: 'support.started',
    resourceType: 'support_access',
    resourceId: id,
    actorName: null,
    accountName: 'Peeters',
    metadata: { minutes: '60' },
    createdAt,
  };
  expect(describeLog(log)).toEqual({
    title: 'support.started',
    facts: [
      '2 januari, 11.12 uur',
      'het systeem',
      'Peeters',
      `support_access ${id}`,
      'minutes: 60',
    ],
  });
});
