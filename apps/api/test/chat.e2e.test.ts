import { randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  BlockedChatMemberPage,
  ChatChanges,
  ChatHistory,
  ChatMessage,
  ChatReportPage,
  ChatReportReceipt,
  ChatRoom,
  ChatRoomPage,
  UploadIntent,
} from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = (by: AuthResponse, method: Method, path: string, body?: object) =>
  api.call(method, path, { token: by.accessToken, body });

const roomOf = async (by: AuthResponse, familyId: string): Promise<ChatRoom> => {
  const response = await call(by, 'GET', `/families/${familyId}/chat/rooms`);
  expect(response.status, response.text).toBe(200);
  const [room, ...more] = response.json<ChatRoomPage>().items;
  expect(more).toEqual([]);
  if (!room) throw new Error('This family has no room');
  return room;
};

/** A family of Lotte, who manages it, with Karim in the given role; and someone from outside. */
async function setUp(role = 'contributor') {
  const [lotte, karim, outsider] = await Promise.all([
    api.register('Lotte'),
    api.register('Karim'),
    api.register('Sofie'),
  ]);
  const { id: familyId, tenantId } = await api.createFamily(lotte.accessToken);
  const karimId = await api.addFamilyMember(familyId, karim.user.id, role);
  const other = await api.createFamily(outsider.accessToken);
  const room = `/chat/rooms/${(await roomOf(lotte, familyId)).id}`;
  return { lotte, karim, karimId, outsider, familyId, tenantId, otherFamilyId: other.id, room };
}

async function say(by: AuthResponse, room: string, body: object | string) {
  const message = typeof body === 'string' ? { body } : body;
  const response = await call(by, 'POST', `${room}/messages`, message);
  expect(response.status, response.text).toBe(201);
  return response.json<ChatMessage>();
}

const history = async (by: AuthResponse, room: string, query = '') =>
  (await call(by, 'GET', `${room}/messages${query}`)).json<ChatHistory>();

const changes = async (by: AuthResponse, room: string, after: number, limit = 25) =>
  (await call(by, 'GET', `${room}/changes?after=${after}&limit=${limit}`)).json<ChatChanges>();

/** What the worker does in the end, for tests that are not about the worker. */
async function photo(by: AuthResponse, familyId: string, processingStatus = 'ready') {
  const response = await call(by, 'POST', `/families/${familyId}/media`, {
    filename: 'zee.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 9,
  });
  const { mediaId: id } = response.json<UploadIntent>();
  await api.database.mediaAsset.update({
    where: { id },
    data: { processingStatus, width: 800, height: 600, checksumSha256: 'x' },
  });
  return id;
}

describe('access to the chat', () => {
  it('comes with every family, once', async () => {
    const { lotte, karim, familyId } = await setUp('reader');
    const room = await roomOf(lotte, familyId);
    expect(room).toMatchObject({ familyId, unreadCount: 0, revision: 0, canWrite: true });
    expect(await roomOf(karim, familyId)).toMatchObject({ id: room.id, canWrite: false });
    await expect(api.database.chatRoom.create({ data: { familyId } })).rejects.toThrow();
  });

  it('is closed to other families, on every route', async () => {
    const { lotte, outsider, karimId, familyId, room } = await setUp();
    const { id } = await say(lotte, room, 'Wie haalt oma op?');
    const routes: [Method, string, object?][] = [
      ['GET', `/families/${familyId}/chat/rooms`],
      ['GET', `${room}/messages`],
      ['GET', `${room}/changes?after=0`],
      ['POST', `${room}/messages`, { body: 'Dag' }],
      ['PUT', `${room}/read`, { sequence: 1 }],
      ['PATCH', `/chat/messages/${id}`, { revision: 1, body: 'Dag' }],
      ['DELETE', `/chat/messages/${id}`],
      ['POST', `/chat/messages/${id}/reports`, { reason: 'other' }],
      ['GET', `/families/${familyId}/chat/reports`],
      ['GET', `/families/${familyId}/chat/blocked-members`],
      ['PUT', `/families/${familyId}/chat/blocked-members/${karimId}`],
      ['DELETE', `/families/${familyId}/chat/blocked-members/${karimId}`],
    ];
    for (const [method, path, body] of routes) {
      expect((await call(outsider, method, path, body)).status, `${method} ${path}`).toBe(404);
      expect((await api.call(method, path, { body })).status, `${method} ${path}`).toBe(401);
    }
    expect((await history(lotte, room)).items).toHaveLength(1);
  });

  it('is closed to care staff, also with a link that allows chat later', async () => {
    const { lotte, familyId, room } = await setUp();
    const staff = await api.register('Amir');
    const tenantId = await api.createTenant(staff.accessToken, 'care_organization');
    const organization = await api.database.organization.findFirstOrThrow({ where: { tenantId } });
    const site = await api.database.organizationSite.create({
      data: { organizationId: organization.id, name: 'Lindehof' },
    });
    const now = new Date();
    const resident = await api.database.recipient.create({
      data: {
        tenantId,
        organizationId: organization.id,
        siteId: site.id,
        displayName: 'Jeanne',
        consentGivenBy: 'resident',
        consentRecordedAt: now,
        consentRecordedBy: staff.user.id,
      },
    });
    await api.database.residentFamilyLink.create({
      data: {
        recipientId: resident.id,
        familyId,
        accessScope: 'content_and_chat',
        consentedBy: lotte.user.id,
        consentedAt: now,
        consentVersion: '2027-01',
      },
    });
    for (const path of [`/families/${familyId}/chat/rooms`, `${room}/messages`]) {
      expect((await call(staff, 'GET', path)).status).toBe(404);
    }
  });

  it('ends at once for someone who is removed', async () => {
    const { lotte, karim, karimId, familyId, room } = await setUp();
    const { id, revision } = await say(karim, room, 'Dag');
    const removed = await call(lotte, 'DELETE', `/families/${familyId}/members/${karimId}`);
    expect(removed.status).toBe(204);
    expect((await call(karim, 'GET', `${room}/messages`)).status).toBe(404);
    expect((await call(karim, 'POST', `${room}/messages`, { body: 'Hallo?' })).status).toBe(404);
    const edit = { revision, body: 'Anders' };
    expect((await call(karim, 'PATCH', `/chat/messages/${id}`, edit)).status).toBe(404);
    expect((await call(karim, 'DELETE', `/chat/messages/${id}`)).status).toBe(404);
    expect((await history(lotte, room)).items).toMatchObject([{ authorName: 'Karim' }]);
  });

  it('lets a reader read, and a closed family only look back', async () => {
    const { lotte, karim, familyId, room } = await setUp('reader');
    const { id } = await say(lotte, room, 'Dag');
    expect((await history(karim, room)).items).toHaveLength(1);
    expect((await call(karim, 'POST', `${room}/messages`, { body: 'Dag' })).status).toBe(403);
    await api.database.family.update({ where: { id: familyId }, data: { status: 'archived' } });
    expect((await history(lotte, room)).items).toMatchObject([{ id, canEdit: false }]);
    expect((await call(lotte, 'POST', `${room}/messages`, { body: 'Dag' })).status).toBe(409);
    expect((await call(lotte, 'DELETE', `/chat/messages/${id}`)).status).toBe(409);
  });
});

describe('chat messages', () => {
  it('come newest first, page by page, and keep their place', async () => {
    const { lotte, karim, room } = await setUp();
    const bodies = ['een', 'twee', 'drie', 'vier', 'vijf'];
    for (const [index, body] of bodies.entries()) await say(index % 2 ? karim : lotte, room, body);
    const seen: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page: ChatHistory = await history(
        lotte,
        room,
        `?limit=2${cursor && `&cursor=${cursor}`}`,
      );
      seen.push(...page.items.map(({ body }) => body));
      cursor = page.nextCursor;
    }
    expect(seen).toEqual(bodies.toReversed());
    expect((await call(lotte, 'GET', `${room}/messages?cursor=x`)).status).toBe(400);
  });

  it('get a number each when everyone talks at once', async () => {
    const { lotte, karim, room } = await setUp();
    const sent = await Promise.all(
      Array.from({ length: 12 }, (_, index) => say(index % 2 ? karim : lotte, room, `${index}`)),
    );
    const numbers = sent.map(({ sequence }) => sequence).toSorted((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
  });

  it('are stored once when a phone sends them again', async () => {
    const { lotte, room } = await setUp();
    const body = { body: 'Dag', clientMessageId: randomUUID() };
    const sent = await Promise.all([1, 2, 3].map(() => say(lotte, room, body)));
    expect(new Set(sent.map(({ id }) => id)).size).toBe(1);
    expect((await history(lotte, room)).items).toHaveLength(1);
  });

  it('are checked for length and content', async () => {
    const { lotte, room } = await setUp();
    const status = async (body: object) =>
      (await call(lotte, 'POST', `${room}/messages`, body)).status;
    expect(await status({ body: ' ' })).toBe(400);
    expect(await status({ body: 'a'.repeat(2_001) })).toBe(400);
    expect(await status({ body: 'a'.repeat(2_000) })).toBe(201);
  });

  it('are changed by their author alone, from the latest version', async () => {
    const { lotte, karim, room } = await setUp();
    const { id, revision } = await say(karim, room, 'Dag');
    const edit = (by: AuthResponse, body: object) =>
      call(by, 'PATCH', `/chat/messages/${id}`, body);
    expect((await edit(lotte, { revision, body: 'Anders' })).status).toBe(403);
    expect((await edit(karim, { revision, body: ' ' })).status).toBe(400);
    const changed = (await edit(karim, { revision, body: 'Dag allemaal' })).json<ChatMessage>();
    expect(changed).toMatchObject({ body: 'Dag allemaal', sequence: 1, revision: 2 });
    expect(changed.editedAt).not.toBeNull();
    expect((await edit(karim, { revision, body: 'Te laat' })).status).toBe(409);
  });

  it('leave an empty place when deleted', async () => {
    const { lotte, karim, room, tenantId } = await setUp();
    const mine = await say(lotte, room, 'Van Lotte');
    const his = await say(karim, room, 'Van Karim');
    const remove = (by: AuthResponse, id: string) => call(by, 'DELETE', `/chat/messages/${id}`);
    expect((await remove(karim, mine.id)).status).toBe(403);
    expect((await remove(karim, his.id)).status).toBe(204);
    expect((await remove(karim, his.id)).status).toBe(404);
    expect((await remove(lotte, mine.id)).status).toBe(204);
    for (const message of (await history(lotte, room)).items) {
      expect(message).toMatchObject({ deleted: true, body: '', canEdit: false });
    }
    const log = await api.database.auditLog.count({
      where: { tenantId, action: 'chat_message.deleted' },
    });
    expect(log).toBe(2);
  });

  it('reach a screen that polls, with what changed in the meantime', async () => {
    const { lotte, karim, room } = await setUp();
    const first = await say(lotte, room, 'Een');
    await say(lotte, room, 'Twee');
    const { revision } = await history(karim, room);
    expect(await changes(karim, room, revision)).toEqual({ items: [], revision, hasMore: false });

    await call(lotte, 'DELETE', `/chat/messages/${first.id}`);
    await say(lotte, room, 'Drie');
    const missed = await changes(karim, room, revision);
    expect(missed.items).toMatchObject([
      { id: first.id, deleted: true, body: '' },
      { body: 'Drie' },
    ]);
    expect(missed).toMatchObject({ revision: revision + 2, hasMore: false });
    const half = await changes(karim, room, revision, 1);
    expect(half).toMatchObject({ revision: revision + 1, hasMore: true });
  });

  it('are limited per minute', async () => {
    const { lotte, karim, room } = await setUp();
    await Promise.all(Array.from({ length: 30 }, (_, index) => say(lotte, room, `${index}`)));
    expect((await call(lotte, 'POST', `${room}/messages`, { body: 'Nog' })).status).toBe(429);
    await say(karim, room, 'Karim mag nog wel');
  });

  it('stay out of the log', async () => {
    const { lotte, karim, room } = await setUp();
    const { id } = await say(lotte, room, 'Geheim recept in de chat');
    const report = { reason: 'other', note: 'Geheime toelichting' };
    await call(karim, 'POST', `/chat/messages/${id}/reports`, report);
    const log = api.logs.join('');
    expect(log).not.toContain('Geheim');
    expect(log).not.toContain('X-Amz-Signature');
  });
});

describe('a photo in the chat', () => {
  it('is for the family, until the message is gone', async () => {
    const { lotte, karim, outsider, familyId, room } = await setUp();
    const id = await photo(lotte, familyId);
    expect((await call(karim, 'GET', `/media/${id}`)).status).toBe(404);
    const message = await say(lotte, room, { attachmentMediaId: id });
    expect(message).toMatchObject({ body: '', attachment: { id, status: 'ready' } });
    expect((await call(karim, 'GET', `/media/${id}`)).status).toBe(200);
    expect((await call(outsider, 'GET', `/media/${id}`)).status).toBe(404);

    await call(lotte, 'DELETE', `/chat/messages/${message.id}`);
    expect((await history(karim, room)).items).toMatchObject([{ attachment: null }]);
    for (const by of [lotte, karim]) {
      expect((await call(by, 'GET', `/media/${id}`)).status).toBe(404);
    }
  });

  it('must be ready, your own, from this family and not in use', async () => {
    const { lotte, karim, familyId, otherFamilyId, room } = await setUp();
    const attach = async (by: AuthResponse, attachmentMediaId: string) =>
      (await call(by, 'POST', `${room}/messages`, { attachmentMediaId })).status;
    const id = await photo(lotte, familyId);
    expect(await attach(karim, id)).toBe(400);
    expect(await attach(lotte, randomUUID())).toBe(400);
    expect(await attach(lotte, await photo(lotte, familyId, 'processing'))).toBe(409);
    await api.addFamilyMember(otherFamilyId, lotte.user.id, 'editor');
    expect(await attach(lotte, await photo(lotte, otherFamilyId))).toBe(400);

    expect((await Promise.all([attach(lotte, id), attach(lotte, id)])).toSorted()).toEqual([
      201, 400,
    ]);
    // A photo from the chat does not slip into the gazette, nor the other way around.
    const write = (mediaIds: string[]) =>
      call(lotte, 'POST', `/families/${familyId}/messages`, { mediaIds });
    expect((await write([id])).status).toBe(400);
    const printed = await photo(lotte, familyId);
    expect((await write([printed])).status).toBe(201);
    expect(await attach(lotte, printed)).toBe(400);
  });
});

describe('unread messages', () => {
  it('count what others said after the last one that was read', async () => {
    const { lotte, karim, familyId, room } = await setUp();
    const unread = async () => (await roomOf(karim, familyId)).unreadCount;
    await say(karim, room, 'Van mezelf');
    const second = await say(lotte, room, 'Twee');
    const third = await say(lotte, room, 'Drie');
    expect(await unread()).toBe(2);

    const read = async (sequence: number) =>
      (await call(karim, 'PUT', `${room}/read`, { sequence })).json<ChatRoom>().unreadCount;
    expect(await read(second.sequence)).toBe(1);
    expect(await read(third.sequence)).toBe(0);
    // An older phone that reports late changes nothing, and nobody can read ahead.
    expect(await read(1)).toBe(0);
    expect(await read(2_000_000_000)).toBe(0);
    const fourth = await say(lotte, room, 'Vier');
    expect(await unread()).toBe(1);
    await call(lotte, 'DELETE', `/chat/messages/${fourth.id}`);
    expect(await unread()).toBe(0);
  });

  it('start from the day someone joins', async () => {
    const { lotte, familyId, room } = await setUp();
    await say(lotte, room, 'Lang geleden');
    const noor = await api.register('Noor');
    await api.addFamilyMember(familyId, noor.user.id, 'contributor');
    expect((await roomOf(noor, familyId)).unreadCount).toBe(0);
    await say(lotte, room, 'Dag Noor');
    expect((await roomOf(noor, familyId)).unreadCount).toBe(1);
  });
});

describe('moderation', () => {
  const reportsOf = async (by: AuthResponse, familyId: string, status = 'open') =>
    (
      await call(by, 'GET', `/families/${familyId}/chat/reports?status=${status}`)
    ).json<ChatReportPage>().items;

  it('shows an admin what was said, also after it was changed or deleted', async () => {
    const { lotte, karim, familyId, room } = await setUp();
    const noor = await api.register('Noor');
    await api.addFamilyMember(familyId, noor.user.id, 'reader');
    const { id, revision } = await say(karim, room, 'Iets lelijks');
    const report = (by: AuthResponse, note?: string) =>
      call(by, 'POST', `/chat/messages/${id}/reports`, { reason: 'hurtful', note });
    expect((await report(karim)).status).toBe(403);
    const receipt = await report(noor, 'Niet fijn');
    expect(receipt.json<ChatReportReceipt>()).toEqual({ reachesAdmin: true });
    expect((await report(noor)).status).toBe(201);
    await call(karim, 'PATCH', `/chat/messages/${id}`, { revision, body: 'Iets liefs' });
    await call(karim, 'DELETE', `/chat/messages/${id}`);

    expect((await call(karim, 'GET', `/families/${familyId}/chat/reports`)).status).toBe(403);
    const reports = await reportsOf(lotte, familyId);
    expect(reports).toMatchObject([
      { body: 'Iets lelijks', note: 'Niet fijn', authorName: 'Karim', messageDeleted: true },
    ]);
    expect(JSON.stringify(reports)).not.toContain(noor.user.id);

    const resolve = `/chat/reports/${reports[0]?.id}/resolve`;
    expect((await call(karim, 'POST', resolve, { outcome: 'dismissed' })).status).toBe(403);
    expect((await call(lotte, 'POST', resolve, { outcome: 'handled' })).status).toBe(200);
    expect(await reportsOf(lotte, familyId)).toEqual([]);
    expect(await reportsOf(lotte, familyId, 'resolved')).toMatchObject([{ outcome: 'handled' }]);
  });

  it('keeps an admin away from reports about themselves', async () => {
    const { lotte, karim, karimId, familyId, room } = await setUp();
    const { id } = await say(lotte, room, 'Van de beheerder');
    const report = () => call(karim, 'POST', `/chat/messages/${id}/reports`, { reason: 'other' });
    expect((await report()).json<ChatReportReceipt>()).toEqual({ reachesAdmin: false });
    expect(await reportsOf(lotte, familyId)).toEqual([]);
    const { id: reportId } = await api.database.chatReport.findFirstOrThrow({
      where: { messageId: id },
    });
    const resolved = await call(lotte, 'POST', `/chat/reports/${reportId}/resolve`, {
      outcome: 'dismissed',
    });
    expect(resolved.status).toBe(404);

    await api.database.familyMember.update({
      where: { id: karimId },
      data: { role: 'family_admin' },
    });
    expect(await reportsOf(karim, familyId)).toHaveLength(1);
  });

  it('lets an admin stop someone from writing, and undo it', async () => {
    const { lotte, karim, karimId, familyId, tenantId, room } = await setUp();
    const { id, revision } = await say(karim, room, 'Dag');
    await say(lotte, room, 'Dag Karim');
    const blocks = `/families/${familyId}/chat/blocked-members`;
    expect((await call(karim, 'PUT', `${blocks}/${karimId}`)).status).toBe(403);
    for (let time = 0; time < 2; time++) {
      expect((await call(lotte, 'PUT', `${blocks}/${karimId}`)).status).toBe(204);
    }
    expect((await call(karim, 'POST', `${room}/messages`, { body: 'Hé' })).status).toBe(403);
    const edit = { revision, body: 'Hé' };
    expect((await call(karim, 'PATCH', `/chat/messages/${id}`, edit)).status).toBe(403);
    expect((await history(karim, room)).items).toHaveLength(2);
    expect(await roomOf(karim, familyId)).toMatchObject({
      blocked: true,
      canWrite: false,
      unreadCount: 1,
    });
    expect((await call(lotte, 'GET', blocks)).json<BlockedChatMemberPage>().items).toMatchObject([
      { memberId: karimId, displayName: 'Karim' },
    ]);

    expect((await call(lotte, 'DELETE', `${blocks}/${karimId}`)).status).toBe(204);
    await say(karim, room, 'Terug');
    const log = await api.database.auditLog.findMany({
      where: { tenantId, resourceId: karimId },
      orderBy: { id: 'asc' },
    });
    expect(log.map(({ action }) => action)).toEqual([
      'chat_member.blocked',
      'chat_member.unblocked',
    ]);
  });

  it('does not let admins block each other, or someone of another family', async () => {
    const { lotte, karimId, otherFamilyId, familyId } = await setUp('family_admin');
    const block = async (memberId: string) =>
      (await call(lotte, 'PUT', `/families/${familyId}/chat/blocked-members/${memberId}`)).status;
    expect(await block(karimId)).toBe(409);
    const stranger = await api.database.familyMember.findFirstOrThrow({
      where: { familyId: otherFamilyId },
    });
    expect(await block(stranger.id)).toBe(404);
    expect(await block('x')).toBe(404);
  });
});
