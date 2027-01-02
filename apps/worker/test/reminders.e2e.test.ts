import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadWorkerEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { MockEmailProvider } from '@fgos/integrations';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { remindOfClosing } from '../src/reminders.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');
const env = loadWorkerEnv();

let database: PrismaClient;
const tenants: string[] = [];
const people: string[] = [];
beforeAll(() => {
  database = createDatabase(env.DATABASE_URL);
});
afterAll(async () => {
  await database.message.deleteMany({ where: { tenantId: { in: tenants } } });
  await database.tenant.deleteMany({ where: { id: { in: tenants } } });
  await database.user.deleteMany({ where: { id: { in: people } } });
  await database.$disconnect();
});

// Far from now, so the demo family and other tests have not been reminded of it.
const morning = new Date('2031-01-28T09:00:00Z');
let email: MockEmailProvider;
beforeEach(() => {
  email = new MockEmailProvider();
});
const round = (now = morning, provider = email) =>
  remindOfClosing({ database, email: provider, appUrl: 'http://localhost:3000/' }, now);
/** Other families in this database get their mail too. */
const mailsTo = (...addresses: string[]) => email.sent.filter(({ to }) => addresses.includes(to));

async function createFamily(
  change: { closingDay?: number | null; status?: string; timezone?: string } = {},
  recipients = ['Oma Jeanne'],
) {
  const member = async (role: string, confirmed = true, closingMail = true) => {
    const user = await database.user.create({
      data: {
        email: `${randomUUID()}@voorbeeld.be`,
        displayName: role,
        emailVerifiedAt: confirmed ? new Date() : null,
      },
    });
    people.push(user.id);
    return { ...user, role, closingMail };
  };
  const [admin, writer, reader, unconfirmed, quiet] = [
    await member('family_admin'),
    await member('contributor'),
    await member('reader'),
    await member('contributor', false),
    await member('contributor', true, false),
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
      createdBy: admin.id,
      ...change,
      familyMembers: {
        create: [admin, writer, reader, unconfirmed, quiet].map(({ id, role, closingMail }) => ({
          userId: id,
          role,
          closingMail,
        })),
      },
      recipients: {
        create: recipients.map((displayName) => ({ displayName, tenantId: tenant.id })),
      },
    },
  });
  const write = (authorId: string, submittedAt: string) =>
    database.message.create({
      data: {
        tenantId: tenant.id,
        familyId: family.id,
        authorId,
        body: 'Een geheim bericht.',
        status: 'submitted',
        submittedAt: new Date(submittedAt),
      },
    });
  const all = [admin, writer, reader, unconfirmed, quiet].map((user) => user.email);
  return { family, admin, writer, all, write };
}

it('reminds who can write and did not, once', async () => {
  const { family, admin, writer, all, write } = await createFamily();
  await write(writer.id, '2031-01-05T12:00:00Z');
  // In January for UTC, and in February for the family: for the next gazette.
  await write(admin.id, '2031-01-31T23:30:00Z');
  await round();
  const mails = mailsTo(...all);
  expect(mails.map(({ to }) => to)).toEqual([admin.email]);
  const mail = mails[0];
  expect(mail?.subject).toBe('De krant van Oma Jeanne sluit over 3 dagen');
  expect(mail?.text).toContain('Er hangt al één bericht aan de waslijn.');
  expect(mail?.text).toContain(`http://localhost:3000/families/${family.id}/berichten/nieuw`);
  expect(mail?.text).not.toContain('geheim');

  await round(new Date('2031-01-29T09:00:00Z'));
  expect(mailsTo(...all)).toHaveLength(1);
  // The next gazette is another day to close.
  await round(new Date('2031-02-27T09:00:00Z'));
  expect(mailsTo(writer.email)).toMatchObject([
    { subject: 'De krant van Oma Jeanne sluit morgen' },
  ]);
});

it('sends one mail when two rounds run together', async () => {
  const { all } = await createFamily();
  await Promise.all([round(), round()]);
  expect(mailsTo(...all)).toHaveLength(2);
});

it('names the family when more people get the gazette', async () => {
  const { admin } = await createFamily({}, ['Oma Jeanne', 'Opa Marcel']);
  await round();
  expect(mailsTo(admin.email)).toMatchObject([
    { subject: 'De krant van Familie Peeters sluit over 3 dagen' },
  ]);
});

it('is quiet at night, too early, and where nothing closes', async () => {
  const usual = await createFamily();
  await round(new Date('2031-01-27T12:00:00Z'));
  await round(new Date('2031-01-28T02:00:00Z'));
  await round(new Date('2031-01-28T21:00:00Z'));
  expect(mailsTo(...usual.all)).toEqual([]);

  const quiet = [
    await createFamily({ closingDay: null }),
    await createFamily({ status: 'paused' }),
    await createFamily({}, []),
    // Three in the morning there.
    await createFamily({ timezone: 'America/New_York' }),
  ];
  await round(new Date('2031-01-28T08:00:00Z'));
  expect(mailsTo(...quiet.flatMap(({ all }) => all))).toEqual([]);
});

it('tries again when the mail server refused', async () => {
  const { all, admin } = await createFamily();
  const broken = new MockEmailProvider();
  broken.send = (message) =>
    message.to === admin.email ? Promise.reject(new Error('Vol.')) : email.send(message);
  await expect(round(morning, broken)).rejects.toThrow('Vol.');
  expect(mailsTo(...all)).toHaveLength(1);
  await round();
  expect(mailsTo(admin.email)).toHaveLength(1);
  expect(mailsTo(...all)).toHaveLength(2);
});
