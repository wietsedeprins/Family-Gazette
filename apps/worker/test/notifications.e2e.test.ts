import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadWorkerEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { MockPushProvider, type PushTicket } from '@fgos/integrations';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { readReceipts, sendNotifications } from '../src/notifications.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
const env = loadWorkerEnv();

let database: PrismaClient;
const tenants: string[] = [];
const people: string[] = [];
beforeAll(() => {
  database = createDatabase(env.DATABASE_URL);
});
afterAll(async () => {
  const mine = { families: { tenantId: { in: tenants } } };
  await database.printOrder.deleteMany({ where: { editions: mine } });
  await database.edition.deleteMany({ where: mine });
  await database.chatMessage.deleteMany({ where: { chatRooms: mine } });
  await database.message.deleteMany({ where: { tenantId: { in: tenants } } });
  await database.recipient.deleteMany({ where: { tenantId: { in: tenants } } });
  await database.tenant.deleteMany({ where: { id: { in: tenants } } });
  await database.user.deleteMany({ where: { id: { in: people } } });
  await database.$disconnect();
});

// Far from now, so the worker of somebody who develops here finds nothing.
const at = (time: string, day = '14') => new Date(`2031-01-${day}T${time}:00Z`);
let push: MockPushProvider;
beforeEach(() => {
  push = new MockPushProvider();
});
const round = (now = at('12:00'), provider = push) =>
  sendNotifications({ database, push: provider }, now);
const heardBy = ({ token }: { token: string }) =>
  push.sent.filter(({ to }) => to === token).map(({ title, body }) => `${title} | ${body}`);

type Person = { id: string; token: string; sessionId: string };
async function createPerson(displayName: string, phoneSince = at('06:00', '10')): Promise<Person> {
  const token = `ExponentPushToken[${randomUUID()}]`;
  const user = await database.user.create({
    data: {
      email: `${randomUUID()}@voorbeeld.be`,
      displayName,
      sessions: {
        create: {
          expiresAt: at('00:00', '30'),
          pushDevice: { create: { token, createdAt: phoneSince } },
        },
      },
    },
    include: { sessions: true },
  });
  people.push(user.id);
  return { id: user.id, token, sessionId: user.sessions[0]?.id ?? '' };
}

async function createFamily(change: { status?: string; timezone?: string } = {}) {
  const [lotte, karim, jeanne] = [
    await createPerson('Lotte'),
    await createPerson('Karim'),
    await createPerson('Jeanne'),
  ];
  const tenant = await database.tenant.create({
    data: { name: 'Familie Peeters', slug: randomUUID(), tenantType: 'consumer' },
  });
  tenants.push(tenant.id);
  const family = await database.family.create({
    data: {
      tenantId: tenant.id,
      name: 'Familie Peeters',
      slug: 'peeters',
      createdBy: lotte.id,
      ...change,
      familyMembers: {
        create: (
          [
            [lotte, 'family_admin'],
            [karim, 'contributor'],
            [jeanne, 'reader'],
          ] as const
        ).map(([{ id }, role]) => ({ userId: id, role, joinedAt: at('06:00', '01') })),
      },
      chatRoom: { create: {} },
      recipients: { create: { displayName: 'Oma Jeanne', tenantId: tenant.id } },
    },
    include: { chatRoom: true, recipients: true },
  });
  const ids = { tenantId: tenant.id, familyId: family.id };
  const write = (author: Person, submittedAt: Date, status = 'submitted') =>
    database.message.create({
      data: { ...ids, authorId: author.id, body: 'Een geheim bericht.', status, submittedAt },
    });
  let sequence = 0;
  const roomId = family.chatRoom?.id ?? '';
  const say = (author: Person, createdAt: Date) => {
    sequence++;
    return database.chatMessage.create({
      data: {
        roomId,
        authorId: author.id,
        body: 'Een geheim gesprek.',
        sequence,
        revision: sequence,
        createdAt,
      },
    });
  };
  const wish = (person: Person, wishes: object) =>
    database.notificationPreference.create({
      data: { userId: person.id, updatedAt: at('06:00', '10'), ...wishes },
    });
  return { family, roomId, ids, lotte, karim, jeanne, write, say, wish };
}

it('tells about messages on the line, together and once', async () => {
  const { family, lotte, karim, jeanne, write } = await createFamily();
  await write(karim, at('11:00'));
  await write(karim, at('11:10'), 'draft');
  await round();
  expect(heardBy(lotte)).toEqual(['Karim hing iets aan de waslijn | Familie Peeters']);
  expect(heardBy(jeanne)).toHaveLength(1);
  expect(heardBy(karim)).toEqual([]);
  const ring = push.sent.find(({ to }) => to === lotte.token);
  expect(ring?.data).toEqual({ kind: 'messages', familyId: family.id });
  expect(JSON.stringify(push.sent)).not.toContain('geheim');

  await write(lotte, at('12:10'));
  await write(karim, at('12:20'));
  await Promise.all([round(at('12:30')), round(at('12:30'))]);
  expect(heardBy(jeanne).slice(1)).toEqual([
    '2 nieuwe berichten aan de waslijn | Van Lotte en Karim, bij Familie Peeters',
  ]);
  expect(heardBy(lotte)).toHaveLength(2);
  expect(heardBy(karim)).toEqual(['Lotte hing iets aan de waslijn | Familie Peeters']);
});

it('keeps quiet at night, and tells it in the morning', async () => {
  const { lotte, karim, write } = await createFamily();
  await write(karim, at('20:30'));
  await round(at('20:31'));
  await round(at('06:59', '15'));
  expect(heardBy(lotte)).toEqual([]);
  await round(at('07:00', '15'));
  expect(heardBy(lotte)).toHaveLength(1);

  const far = await createFamily({ timezone: 'America/New_York' });
  await far.write(far.karim, at('08:00'));
  await round(at('08:01'));
  expect(heardBy(far.lotte)).toEqual([]);
});

it('says who wrote in the chat to whoever asked for it, once until they look', async () => {
  const { roomId, lotte, karim, jeanne, say, wish } = await createFamily();
  await wish(lotte, { chat: true });
  await say(karim, at('11:00'));
  await say(jeanne, at('11:01'));
  // Somebody who has the chat open is reading this one now.
  await say(karim, new Date(at('12:00').getTime() - 5_000));
  await round();
  expect(heardBy(lotte)).toEqual(['Karim en Jeanne schreven in de chat | Familie Peeters']);
  expect(heardBy(jeanne)).toEqual([]);
  expect(JSON.stringify(push.sent)).not.toContain('geheim');
  await round(at('12:05'));
  expect(heardBy(lotte)).toHaveLength(1);

  const read = { roomId, userId: lotte.id, lastReadSequence: 3 };
  await database.chatRoomMember.create({ data: read });
  await round(at('12:10'));
  expect(heardBy(lotte)).toHaveLength(1);
  await say(karim, at('12:11'));
  await round(at('12:15'));
  expect(heardBy(lotte).slice(1)).toEqual(['Karim schreef in de chat | Familie Peeters']);
});

it('tells when a gazette is ready and when it leaves', async () => {
  const { family, ids, lotte, karim, jeanne } = await createFamily();
  const recipientId = family.recipients[0]?.id ?? '';
  const edition = await database.edition.create({
    data: {
      ...ids,
      recipientId,
      publicationType: 'gazette',
      periodStart: new Date('2030-12-01'),
      periodEnd: new Date('2030-12-31'),
      status: 'rendered',
      contentSnapshot: {},
      layoutSnapshot: {},
      composedAt: at('10:00'),
      createdBy: lotte.id,
      approvedBy: lotte.id,
      approvedAt: at('10:00'),
      generatedDocuments: {
        create: {
          documentType: 'digital_pdf',
          storageKey: `editions/${randomUUID()}/a.pdf`,
          checksumSha256: 'a'.repeat(64),
          pageCount: 4,
          fileSizeBytes: 1,
          validationReport: {},
          createdAt: at('11:00'),
        },
      },
    },
  });
  await round();
  expect(heardBy(karim)).toEqual([
    'De krant voor Oma Jeanne is klaar | In de kiosk kun je al bladeren.',
  ]);
  expect(push.sent.find(({ to }) => to === karim.token)?.data).toEqual({
    kind: 'gazette',
    familyId: family.id,
    editionId: edition.id,
  });
  // Lotte let it be made.
  expect(heardBy(lotte)).toEqual([]);

  await database.printOrder.create({
    data: {
      editionId: edition.id,
      recipientId,
      orderedBy: lotte.id,
      provider: 'mock',
      productionMode: 'external',
      status: 'shipped',
      idempotencyKey: randomUUID(),
      shippingAddressSnapshot: {},
      shippedAt: at('12:10'),
    },
  });
  await round(at('12:30'));
  for (const person of [lotte, karim, jeanne]) {
    expect(heardBy(person).at(-1)).toBe(
      'De krant voor Oma Jeanne is onderweg | Straks in de brievenbus.',
    );
  }
});

it('is silent for whoever does not want it, is gone, or has nothing to do with it', async () => {
  const { ids, lotte, karim, jeanne, write, wish } = await createFamily();
  const stranger = await createFamily();
  await wish(lotte, { messages: false });
  await database.familyMember.updateMany({
    where: { familyId: ids.familyId, userId: jeanne.id },
    data: { status: 'removed' },
  });
  const signedOut = await createPerson('Noor');
  await database.familyMember.create({
    data: { familyId: ids.familyId, userId: signedOut.id, role: 'reader' },
  });
  await database.session.update({
    where: { id: signedOut.sessionId },
    data: { revokedAt: at('06:00') },
  });
  // Only what comes after the phone is there.
  const late = await createPerson('Wout', at('11:30'));
  await database.familyMember.create({
    data: {
      familyId: ids.familyId,
      userId: late.id,
      role: 'reader',
      joinedAt: at('06:00', '01'),
    },
  });
  await write(karim, at('11:00'));
  await round();
  for (const person of [lotte, jeanne, signedOut, late, stranger.lotte, stranger.karim]) {
    expect(heardBy(person)).toEqual([]);
  }

  const paused = await createFamily({ status: 'paused' });
  await paused.write(paused.karim, at('11:00'));
  await round();
  expect(heardBy(paused.lotte)).toEqual([]);
});

it('tries again after an outage, and not after a refusal', async () => {
  const { lotte, karim, jeanne, write } = await createFamily();
  await write(karim, at('11:00'));
  const broken = new MockPushProvider();
  broken.send = async (messages) =>
    messages.map(({ to }): PushTicket => ({ status: to === lotte.token ? 'retry' : 'refused' }));
  await expect(round(at('12:00'), broken)).rejects.toThrow('did not take every');
  await round();
  expect(heardBy(lotte)).toHaveLength(1);
  expect(heardBy(jeanne)).toEqual([]);
});

it('forgets a phone that took the app away', async () => {
  const { lotte, karim, jeanne, write } = await createFamily();
  const phones = () =>
    database.pushDevice.count({
      where: { sessionId: { in: [lotte.sessionId, jeanne.sessionId] } },
    });
  await write(karim, at('11:00'));
  push.gone.add(lotte.token);
  await round();
  await readReceipts({ database, push });
  expect(await phones()).toBe(2);
  const where = { sessionId: { in: [lotte.sessionId, jeanne.sessionId] } };
  await database.pushTicket.updateMany({
    where,
    data: { createdAt: new Date(Date.now() - 16 * 60_000) },
  });
  await readReceipts({ database, push });
  expect(await phones()).toBe(1);
  expect(await database.pushTicket.count({ where })).toBe(0);

  const gone = new MockPushProvider();
  gone.send = async (messages) => messages.map((): PushTicket => ({ status: 'gone' }));
  await write(karim, at('12:10'));
  await round(at('12:30'), gone);
  expect(await phones()).toBe(0);
});

it('does nothing when notifications from the server are off', async () => {
  await sendNotifications({ database, push: undefined }, at('12:00'));
  await readReceipts({ database, push: undefined });
  expect(push.sent).toEqual([]);
});
