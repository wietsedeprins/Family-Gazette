import {
  type AuthResponse,
  birthdayPageSchema,
  birthdaySchema,
  closingSchema,
  familySchema,
} from '@fgos/contracts';
import { addDays, todayIn } from '@fgos/domain';
import { contentSnapshotSchema } from '@fgos/publication';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
let owner: AuthResponse;
let writer: AuthResponse;
let reader: AuthResponse;
let stranger: AuthResponse;
let family: { id: string; tenantId: string };
beforeAll(async () => {
  api = await TestApi.start();
  [owner, writer, reader, stranger] = [
    await api.register('Lotte'),
    await api.register('Karim'),
    await api.register('Jeanne'),
    await api.register('Vreemde'),
  ];
  family = await api.createFamily(owner.accessToken);
  await api.addFamilyMember(family.id, writer.user.id, 'contributor');
  await api.addFamilyMember(family.id, reader.user.id, 'reader');
  await api.createFamily(stranger.accessToken);
});
afterAll(() => api.close());

const today = todayIn('Europe/Brussels');
const bornOn = (date: string, year: number | null = null) => ({
  day: Number(date.slice(8)),
  month: Number(date.slice(5, 7)),
  year,
});
const path = () => `/families/${family.id}/birthdays`;
const add = async (name: string, date: object, token = writer.accessToken) =>
  api.call('POST', path(), { token, body: { name, ...date } });

describe('birthdays', () => {
  it('are listed from today on, page by page, for everyone in the family', async () => {
    // A date that exists in every year, so the test also works around a 29 February.
    const names = ['Morgen', 'Gisteren', 'Vandaag'];
    const dates = [addDays(today, 1), addDays(today, -1), today];
    for (const [at, name] of names.entries()) {
      const made = await add(name, bornOn(dates[at] ?? today));
      expect(made.status).toBe(201);
      birthdaySchema.parse(made.json());
    }
    const list = async (query: string) =>
      birthdayPageSchema.parse(
        (await api.call('GET', `${path()}?${query}`, { token: reader.accessToken })).json(),
      );
    const first = await list('limit=2');
    expect(first.items.map(({ name }) => name)).toEqual(['Vandaag', 'Morgen']);
    expect(first.items[0]?.next).toEqual({ date: today, age: null });
    const second = await list(`limit=2&cursor=${first.nextCursor}`);
    expect(second.items.map(({ name }) => name)).toEqual(['Gisteren']);
    expect(second.nextCursor).toBeNull();
  });

  it('are changed and removed by who writes along, not by a reader', async () => {
    const born = bornOn(today, 1990);
    const made = birthdaySchema.parse((await add('Karim', born)).json());
    const route = `/birthdays/${made.id}`;
    const change = { ...born, name: 'Karim P.', year: null, updatedAt: made.updatedAt };
    const patch = (token: string) => api.call('PATCH', route, { token, body: change });
    expect((await patch(reader.accessToken)).status).toBe(403);
    expect((await add('Nee', born, reader.accessToken)).status).toBe(403);
    const changed = await patch(writer.accessToken);
    expect(changed.json()).toMatchObject({ name: 'Karim P.', year: null });
    expect((await patch(writer.accessToken)).status).toBe(409);

    const remove = (token: string) => api.call('DELETE', route, { token });
    expect((await remove(reader.accessToken)).status).toBe(403);
    expect((await remove(writer.accessToken)).status).toBe(204);
    expect((await remove(writer.accessToken)).status).toBe(404);
    const log = await api.database.auditLog.findMany({ where: { resourceId: made.id } });
    expect(log.map(({ action }) => action)).toEqual([
      'birthday.created',
      'birthday.updated',
      'birthday.deleted',
    ]);
    expect(JSON.stringify(log.map(({ metadata }) => metadata))).not.toContain('Karim');
  });

  it('do not exist for another family', async () => {
    const made = birthdaySchema.parse((await add('Geheim', bornOn(today))).json());
    const token = stranger.accessToken;
    const body = { name: 'Weg', day: 1, month: 1, year: null, updatedAt: made.updatedAt };
    const answers = await Promise.all([
      api.call('GET', path(), { token }),
      api.call('POST', path(), { token, body: { name: 'Weg', day: 1, month: 1 } }),
      api.call('PATCH', `/birthdays/${made.id}`, { token, body }),
      api.call('DELETE', `/birthdays/${made.id}`, { token }),
      api.call('GET', `/families/${family.id}/closing`, { token }),
      api.call('PUT', `/families/${family.id}/closing/mail`, { token, body: { mailMe: false } }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect((await api.call('GET', path())).status).toBe(401);
  });

  it('refuses a day that does not exist', async () => {
    const answer = await add('Noor', { day: 31, month: 4 });
    expect(answer.status).toBe(400);
    expect(answer.text).toContain('day');
    const data = {
      familyId: family.id,
      tenantId: family.tenantId,
      name: 'Noor',
      createdBy: owner.user.id,
    };
    await expect(
      api.database.birthday.create({ data: { ...data, day: 31, month: 4 } }),
    ).rejects.toThrow(/birthdays_date/);
  });
});

describe('birthdays in a gazette', () => {
  it('are copied when it is made, and stay as they were', async () => {
    const other = await api.createFamily(owner.accessToken);
    const scope = { familyId: other.id, tenantId: other.tenantId };
    const recipient = await api.database.recipient.create({
      data: { ...scope, displayName: 'Oma Jeanne', deliveryMode: 'digital' },
    });
    await api.database.message.create({
      data: {
        ...scope,
        authorId: owner.user.id,
        body: 'Dag oma.',
        status: 'submitted',
        submittedAt: new Date('2026-12-10T12:00:00Z'),
      },
    });
    const token = owner.accessToken;
    for (const [name, day, month, year] of [
      ['Lotte', 9, 2, null],
      ['Noor', 11, 1, 2021],
      ['Sint', 6, 12, null],
      ['Baby', 20, 12, 2026],
    ] as const) {
      const body = { name, day, month, year };
      const made = await api.call('POST', `/families/${other.id}/birthdays`, { token, body });
      expect(made.status).toBe(201);
    }
    const compose = async (publicationType: 'gazette' | 'yearbook') => {
      const created = await api.call('POST', `/families/${other.id}/editions`, {
        token,
        body: {
          recipientId: recipient.id,
          publicationType,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
        },
      });
      const { id } = created.json<{ id: string }>();
      const composed = await api.call('POST', `/editions/${id}/compose`, { token, body: {} });
      expect(composed.status, composed.text).toBeLessThan(300);
      const { contentSnapshot } = await api.database.edition.findUniqueOrThrow({ where: { id } });
      return contentSnapshotSchema.parse(contentSnapshot);
    };
    const [yearbook, gazette] = [await compose('yearbook'), await compose('gazette')];
    // A yearbook looks back, and a gazette is read in the month after it.
    expect(yearbook.birthdays).toEqual([{ name: 'Sint', date: '2026-12-06', age: null }]);
    expect(gazette.birthdays).toEqual([
      { name: 'Sint', date: '2026-12-06', age: null },
      { name: 'Noor', date: '2027-01-11', age: 6 },
    ]);
    // And it tells when the one after it closes, never a day that passed.
    const { closing } = closingSchema.parse(
      (await api.call('GET', `/families/${other.id}/closing`, { token })).json(),
    );
    expect(closing).not.toBeNull();
    expect(gazette.nextClosing).toBe(closing?.closesOn);
    expect(yearbook.nextClosing).toBeNull();
  });
});

describe('the day on which the gazette closes', () => {
  const closing = async (token: string) =>
    closingSchema.parse(
      (await api.call('GET', `/families/${family.id}/closing`, { token })).json(),
    );

  it('counts what hangs on the line', async () => {
    const before = await closing(writer.accessToken);
    expect(before.closing).toMatchObject({ messages: 0, wroteMyself: false });
    expect(before.mailMe).toBe(true);
    await api.database.message.create({
      data: {
        familyId: family.id,
        tenantId: family.tenantId,
        authorId: writer.user.id,
        body: 'Dag.',
        status: 'submitted',
        submittedAt: new Date(),
      },
    });
    expect((await closing(writer.accessToken)).closing).toMatchObject({
      messages: 1,
      wroteMyself: true,
    });
    expect((await closing(owner.accessToken)).closing?.wroteMyself).toBe(false);
  });

  it('says whose gazette it is, and when the next ones close', async () => {
    expect((await closing(reader.accessToken)).closing?.gazetteName).toBeNull();
    const receive = (displayName: string) =>
      api.database.recipient.create({
        data: { familyId: family.id, tenantId: family.tenantId, displayName },
      });
    await receive('Oma Jeanne');
    const first = (await closing(reader.accessToken)).closing;
    expect(first?.gazetteName).toBe('Oma Jeanne');
    await receive('Opa Marcel');
    const stored = await api.database.family.findUniqueOrThrow({ where: { id: family.id } });
    expect((await closing(reader.accessToken)).closing?.gazetteName).toBe(stored.name);
    const days = [first?.closesOn ?? '', ...(first?.later ?? [])];
    expect(days).toHaveLength(3);
    // The last day of three months in a row.
    for (const day of days) expect(addDays(day, 1).slice(8)).toBe('01');
    expect([...days].sort()).toEqual(days);
  });

  it('is chosen by an admin, and can be left out', async () => {
    const route = `/families/${family.id}`;
    const read = async () =>
      familySchema.parse((await api.call('GET', route, { token: owner.accessToken })).json());
    const choose = async (closingDay: number | null, token = owner.accessToken) => {
      const { updatedAt } = await read();
      return api.call('PATCH', route, { token, body: { updatedAt, closingDay } });
    };
    expect((await read()).closingDay).toBe(31);
    expect((await choose(20, writer.accessToken)).status).toBe(403);
    expect((await choose(32)).status).toBe(400);
    expect((await choose(20)).json()).toMatchObject({ closingDay: 20 });
    expect((await closing(reader.accessToken)).closing?.closesOn.slice(8)).toBe('20');
    expect((await choose(null)).status).toBe(200);
    expect((await closing(reader.accessToken)).closing).toBeNull();
  });

  it('lets everybody decide about their own mail', async () => {
    const off = await api.call('PUT', `/families/${family.id}/closing/mail`, {
      token: reader.accessToken,
      body: { mailMe: false },
    });
    expect(closingSchema.parse(off.json()).mailMe).toBe(false);
    expect((await closing(writer.accessToken)).mailMe).toBe(true);
  });
});
