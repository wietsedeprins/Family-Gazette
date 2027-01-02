import { createHash, randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  ContentLimits,
  Media,
  Message,
  MessagePage,
  PhotoEditState,
  UploadIntent,
} from '@fgos/contracts';
import { untouchedPhoto } from '@fgos/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  api = await TestApi.start();
});
afterAll(() => api.close());

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('zee en wind')]);

/** A family of Lotte, who manages it, with Karim in the given role; and someone from outside. */
async function setUp(role = 'contributor') {
  const [lotte, karim, outsider] = await Promise.all([
    api.register('Lotte'),
    api.register('Karim'),
    api.register('Sofie'),
  ]);
  const { id: familyId, tenantId } = await api.createFamily(lotte.accessToken);
  await api.addFamilyMember(familyId, karim.user.id, role);
  const other = await api.createFamily(outsider.accessToken);
  return { lotte, karim, outsider, familyId, tenantId, otherFamilyId: other.id };
}

const call = (by: AuthResponse, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string) =>
  api.call(method, path, { token: by.accessToken });
const send = (by: AuthResponse, method: 'POST' | 'PATCH', path: string, body: object) =>
  api.call(method, path, { token: by.accessToken, body });

const announce = (by: AuthResponse, familyId: string, change: object = {}) =>
  send(by, 'POST', `/families/${familyId}/media`, {
    filename: 'zee.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: jpeg.length,
    ...change,
  });

const put = ({ uploadUrl, headers }: UploadIntent, body: Buffer) =>
  fetch(uploadUrl, { method: 'PUT', headers, body: new Uint8Array(body) });

async function upload(by: AuthResponse, familyId: string, body = jpeg, change: object = {}) {
  const intent = (
    await announce(by, familyId, { sizeBytes: body.length, ...change })
  ).json<UploadIntent>();
  expect((await put(intent, body)).status).toBe(200);
  return intent.mediaId;
}

/** What the worker does in the end, for tests that are not about the worker. */
async function readyPhoto(by: AuthResponse, familyId: string): Promise<string> {
  const { mediaId: id } = (await announce(by, familyId)).json<UploadIntent>();
  await api.database.mediaAsset.update({
    where: { id },
    data: { processingStatus: 'ready', width: 800, height: 600, checksumSha256: 'x' },
  });
  return id;
}

async function write(by: AuthResponse, familyId: string, body: object = { body: 'Dag oma' }) {
  const response = await send(by, 'POST', `/families/${familyId}/messages`, body);
  expect(response.status, response.text).toBe(201);
  return response.json<Message>();
}

async function writeAndSubmit(by: AuthResponse, familyId: string, body?: object) {
  const { id } = await write(by, familyId, body);
  const response = await call(by, 'POST', `/messages/${id}/submit`);
  expect(response.status, response.text).toBe(200);
  return response.json<Message>();
}

/** Puts a message in an edition with this status. */
async function publish(message: Message, tenantId: string, status: string) {
  const { familyId } = message;
  const recipient = await api.database.recipient.create({
    data: { tenantId, familyId, displayName: 'Oma', deliveryMode: 'digital' },
  });
  const day = new Date('2027-01-01');
  const { createdBy } = await api.database.family.findUniqueOrThrow({ where: { id: familyId } });
  return api.database.edition.create({
    data: {
      tenantId,
      familyId,
      recipientId: recipient.id,
      publicationType: 'gazette',
      periodStart: day,
      periodEnd: day,
      status,
      createdBy,
      composedAt: new Date(),
      contentSnapshot: { messages: [{ body: message.body }] },
      layoutSnapshot: { pages: [] },
      ...(status !== 'review' && { approvedAt: new Date(), approvedBy: createdBy }),
      editionMessages: { create: { messageId: message.id } },
    },
  });
}

describe('uploads', () => {
  it('go straight to the storage and are picked up once', async () => {
    const { lotte, familyId } = await setUp();
    const checksum = createHash('sha256').update(jpeg).digest('hex');
    const response = await announce(lotte, familyId, { checksum });
    expect(response.status).toBe(201);
    const intent = response.json<UploadIntent>();
    const complete = () => call(lotte, 'POST', `/media/${intent.mediaId}/complete`);

    expect((await complete()).status).toBe(409);
    expect((await put(intent, jpeg)).status).toBe(200);
    for (const result of await Promise.all([complete(), complete(), complete()])) {
      expect(result.status).toBe(200);
      expect(result.json<Media>()).toMatchObject({ status: 'processing', displayUrl: null });
    }
    expect(await api.queuedMedia(intent.mediaId)).toBe(true);
  });

  it('leave a finished photo alone when completed again', async () => {
    const { lotte, familyId } = await setUp();
    const id = await readyPhoto(lotte, familyId);
    const media = (await call(lotte, 'POST', `/media/${id}/complete`)).json<Media>();
    expect(media).toMatchObject({ status: 'ready', width: 800, height: 600, rejection: null });
    expect(media.displayUrl).toContain(`/media/${id}/display.webp?`);
    expect(await api.queuedMedia(id)).toBe(false);
  });

  it('can be tried again after the worker gave up', async () => {
    const { lotte, familyId } = await setUp();
    const id = await upload(lotte, familyId);
    await api.database.mediaAsset.update({
      where: { id },
      data: { processingStatus: 'failed' },
    });
    const response = await call(lotte, 'POST', `/media/${id}/complete`);
    expect(response.json<Media>().status).toBe('processing');
    expect(await api.queuedMedia(id)).toBe(true);
  });

  it('refuse a file that is not what it claims to be', async () => {
    const { lotte, familyId } = await setUp();
    const script = Buffer.from('<svg onload="alert(1)">');
    const spoofed = await upload(lotte, familyId, script);
    const response = await call(lotte, 'POST', `/media/${spoofed}/complete`);
    expect(response.json<Media>()).toMatchObject({ status: 'rejected', rejection: 'unsupported' });
    expect(await api.queuedMedia(spoofed)).toBe(false);
    expect(await api.storage.size(`uploads/${spoofed}`)).toBeUndefined();

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const asJpeg = await upload(lotte, familyId, png);
    const second = await call(lotte, 'POST', `/media/${asJpeg}/complete`);
    expect(second.json<Media>().rejection).toBe('unsupported');
  });

  it('refuse other types, other extensions and files that are too large', async () => {
    const { lotte, familyId } = await setUp();
    const status = async (change: object) => (await announce(lotte, familyId, change)).status;
    expect(await status({ mimeType: 'image/gif', filename: 'zee.gif' })).toBe(400);
    expect(await status({ filename: 'zee.exe' })).toBe(400);
    expect(await status({ sizeBytes: 25 * 1024 * 1024 + 1 })).toBe(413);

    // The signature only covers the announced size and type.
    const intent = (await announce(lotte, familyId)).json<UploadIntent>();
    expect((await put(intent, Buffer.concat([jpeg, jpeg]))).status).toBe(403);
    const headers = { 'content-type': 'text/html' };
    expect((await put({ ...intent, headers }, jpeg)).status).toBe(403);
  });

  it('notice a file with another size in the storage', async () => {
    const { lotte, familyId } = await setUp();
    const { mediaId } = (await announce(lotte, familyId)).json<UploadIntent>();
    await api.storage.write(`uploads/${mediaId}`, Buffer.concat([jpeg, jpeg]), 'image/jpeg');
    const response = await call(lotte, 'POST', `/media/${mediaId}/complete`);
    expect(response.json<Media>().rejection).toBe('size_mismatch');
  });

  it('are not for readers and outsiders', async () => {
    const { lotte, karim, outsider, familyId, otherFamilyId } = await setUp('reader');
    expect((await announce(karim, familyId)).status).toBe(403);
    expect((await announce(outsider, familyId)).status).toBe(404);
    expect((await api.call('POST', `/families/${familyId}/media`, { body: {} })).status).toBe(401);

    const id = await readyPhoto(lotte, familyId);
    expect((await call(outsider, 'POST', `/media/${id}/complete`)).status).toBe(404);
    expect((await call(outsider, 'GET', `/media/${id}`)).status).toBe(404);
    // Not even in another family of the person who uploaded it.
    await api.addFamilyMember(otherFamilyId, lotte.user.id, 'editor');
    const body = { body: 'Dag', mediaIds: [id] };
    const elsewhere = await send(lotte, 'POST', `/families/${otherFamilyId}/messages`, body);
    expect(elsewhere.status).toBe(400);
  });

  it('give a phone the address on which it reached the API', async () => {
    const { lotte, familyId } = await setUp();
    const response = await api.call('POST', `/families/${familyId}/media`, {
      token: lotte.accessToken,
      host: '192.168.0.12:3001',
      body: { filename: 'a.png', mimeType: 'image/png', sizeBytes: 9 },
    });
    const { origin } = new URL(response.json<UploadIntent>().uploadUrl);
    expect(origin).toBe('http://192.168.0.12:9000');
  });
});

describe('editing a photo', () => {
  const edit = (by: AuthResponse, id: string, change: object = { brightness: 20 }) =>
    send(by, 'POST', `/media/${id}/edits`, { ...untouchedPhoto, ...change });
  const ready = (id: string) =>
    api.database.mediaAsset.update({
      where: { id },
      data: { processingStatus: 'ready', width: 400, height: 300, checksumSha256: 'x' },
    });

  it('makes a photo of its own, that the author puts in the message', async () => {
    const { lotte, familyId } = await setUp();
    const photo = await readyPhoto(lotte, familyId);
    const message = await writeAndSubmit(lotte, familyId, { mediaIds: [photo] });
    const made = await edit(lotte, photo);
    expect(made.status, made.text).toBe(201);
    const { id, status } = made.json<Media>();
    expect(status).toBe('processing');
    expect(id).not.toBe(photo);
    expect(await api.queuedMedia(id)).toBe(true);
    const current = (await call(lotte, 'GET', `/messages/${message.id}`)).json<Message>();
    expect(current.media[0]?.id).toBe(photo);

    await ready(id);
    const { updatedAt } = message;
    const changed = await send(lotte, 'PATCH', `/messages/${message.id}`, {
      updatedAt,
      mediaIds: [id],
    });
    expect(changed.json<Message>().media).toMatchObject([{ id, width: 400 }]);
  });

  it('always starts from the photo that was sent', async () => {
    const { lotte, familyId } = await setUp();
    const photo = await readyPhoto(lotte, familyId);
    const first = (await edit(lotte, photo)).json<Media>().id;
    await ready(first);
    const state = (await call(lotte, 'GET', `/media/${first}/edit`)).json<PhotoEditState>();
    expect(state).toMatchObject({
      original: { id: photo, width: 800 },
      edit: { ...untouchedPhoto, brightness: 20 },
    });
    const second = (await edit(lotte, first, { turn: 90 })).json<Media>().id;
    expect(await api.database.mediaAsset.findUnique({ where: { id: second } })).toMatchObject({
      sourceMediaId: photo,
    });
    // Putting everything back gives the first photo itself.
    expect((await edit(lotte, first, { brightness: 0 })).json<Media>().id).toBe(photo);
  });

  it('refuses what cannot be printed or is not ready', async () => {
    const { lotte, familyId } = await setUp();
    const photo = await readyPhoto(lotte, familyId);
    const small = { crop: { x: 0, y: 0, width: 0.2, height: 1 } };
    expect((await edit(lotte, photo, small)).status).toBe(400);
    expect((await edit(lotte, photo, { turn: 45 })).status).toBe(400);
    const { mediaId } = (await announce(lotte, familyId)).json<UploadIntent>();
    expect((await edit(lotte, mediaId)).status).toBe(409);
    await api.database.family.update({ where: { id: familyId }, data: { status: 'archived' } });
    expect((await edit(lotte, photo)).status).toBe(409);
  });

  it('is only for who sent the photo', async () => {
    const { lotte, karim, outsider, familyId } = await setUp('family_admin');
    const photo = await readyPhoto(lotte, familyId);
    await writeAndSubmit(lotte, familyId, { mediaIds: [photo] });
    for (const by of [karim, outsider]) {
      expect((await edit(by, photo)).status).toBe(404);
      expect((await call(by, 'GET', `/media/${photo}/edit`)).status).toBe(404);
    }
    // What was cut off is not for the family either.
    const made = (await edit(lotte, photo)).json<Media>().id;
    await ready(made);
    await writeAndSubmit(lotte, familyId, { body: 'Nog eens', mediaIds: [made] });
    expect((await call(karim, 'GET', `/media/${made}`)).status).toBe(200);
    expect((await call(karim, 'GET', `/media/${made}/edit`)).status).toBe(404);
  });
});

describe('messages', () => {
  it('stay private until they are submitted', async () => {
    const { lotte, karim, outsider, familyId } = await setUp('reader');
    const photo = await readyPhoto(lotte, familyId);
    const draft = await write(lotte, familyId, {
      body: '  De stoel op het balkon is voor jou.  ',
      messageType: 'memory',
      sourceLocale: 'fr-BE',
      mediaIds: [photo],
    });
    expect(draft).toMatchObject({
      body: 'De stoel op het balkon is voor jou.',
      messageType: 'memory',
      sourceLocale: 'fr-BE',
      status: 'draft',
      submittedAt: null,
      authorName: 'Lotte',
      canEdit: true,
    });
    const feed = async (by: AuthResponse, status = 'submitted') =>
      (await call(by, 'GET', `/families/${familyId}/messages?status=${status}`)).json<MessagePage>()
        .items;
    expect(await feed(lotte, 'draft')).toHaveLength(1);
    for (const path of [`/messages/${draft.id}`, `/media/${photo}`]) {
      expect((await call(karim, 'GET', path)).status).toBe(404);
    }
    expect(await feed(karim, 'draft')).toEqual([]);

    const submitted = await call(lotte, 'POST', `/messages/${draft.id}/submit`);
    expect(submitted.json<Message>().status).toBe('submitted');
    expect(await feed(karim)).toMatchObject([
      { id: draft.id, canEdit: false, canArchive: false, canDelete: false },
    ]);
    expect((await call(karim, 'GET', `/media/${photo}`)).status).toBe(200);
    for (const path of [`/messages/${draft.id}`, `/media/${photo}`]) {
      expect((await call(outsider, 'GET', path)).status).toBe(404);
    }
    expect((await call(outsider, 'GET', `/families/${familyId}/messages`)).status).toBe(404);
  });

  it('need words or a photo, and a role that may write', async () => {
    const { lotte, karim, familyId } = await setUp('reader');
    const path = `/families/${familyId}/messages`;
    expect((await send(lotte, 'POST', path, { body: ' ' })).status).toBe(400);
    expect((await send(lotte, 'POST', path, { body: 'a', messageType: 'ad' })).status).toBe(400);
    expect((await send(karim, 'POST', path, { body: 'Dag' })).status).toBe(403);
  });

  it('come newest first, page by page', async () => {
    const { lotte, familyId } = await setUp();
    const bodies = ['een', 'twee', 'drie', 'vier', 'vijf'];
    const messages: Message[] = [];
    for (const body of bodies) messages.push(await writeAndSubmit(lotte, familyId, { body }));
    // The same moment must not hide or repeat a message on the next page.
    const submittedAt = new Date();
    await api.database.message.updateMany({
      where: { id: { in: messages.slice(1, 4).map(({ id }) => id) } },
      data: { submittedAt: new Date(submittedAt.getTime() - 60_000) },
    });
    const seen: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const path: string = `/families/${familyId}/messages?limit=2${cursor && `&cursor=${cursor}`}`;
      const page: MessagePage = (await call(lotte, 'GET', path)).json<MessagePage>();
      seen.push(...page.items.map(({ body }) => body));
      cursor = page.nextCursor;
    }
    expect(seen.toSorted()).toEqual(bodies.toSorted());
    expect(seen[0]).toBe('vijf');
    const unknown = `/families/${familyId}/messages?cursor=${randomUUID()}`;
    expect((await call(lotte, 'GET', unknown)).status).toBe(400);
  });

  it('keep the order of their photos', async () => {
    const { lotte, familyId } = await setUp();
    const photos = await Promise.all([1, 2, 3].map(() => readyPhoto(lotte, familyId)));
    const message = await write(lotte, familyId, { body: 'Zee', mediaIds: photos });
    const ids = ({ media }: Message) => media.map(({ id }) => id);
    expect(ids(message)).toEqual(photos);

    const mediaIds = [photos[2], photos[0]];
    const { updatedAt } = message;
    const changed = await send(lotte, 'PATCH', `/messages/${message.id}`, { updatedAt, mediaIds });
    expect(ids(changed.json<Message>())).toEqual(mediaIds);
    const again = (await call(lotte, 'GET', `/messages/${message.id}`)).json<Message>();
    expect(ids(again)).toEqual(mediaIds);
  });

  it('hold as many photos as the plan of the family allows', async () => {
    const { lotte, familyId } = await setUp();
    const limits = async () =>
      (await call(lotte, 'GET', `/families/${familyId}/content-limits`)).json<ContentLimits>();
    expect((await limits()).imagesPerMessage).toBe(10);
    const photos = await Promise.all(Array.from({ length: 11 }, () => readyPhoto(lotte, familyId)));
    const body = { body: 'Veel zee', mediaIds: photos };
    const refused = await send(lotte, 'POST', `/families/${familyId}/messages`, body);
    expect(refused.status).toBe(402);
    expect(refused.text).toContain('at most 10 photos');

    await api.database.subscription.updateMany({
      where: { familyId },
      data: { planCode: 'hele-familie' },
    });
    expect((await limits()).imagesPerMessage).toBe(20);
    expect((await write(lotte, familyId, body)).media).toHaveLength(11);
  });

  it('only take photos of their own author, once', async () => {
    const { lotte, karim, familyId } = await setUp();
    const photo = await readyPhoto(lotte, familyId);
    const path = `/families/${familyId}/messages`;
    expect((await send(karim, 'POST', path, { mediaIds: [photo] })).status).toBe(400);
    await write(lotte, familyId, { mediaIds: [photo] });
    expect((await send(lotte, 'POST', path, { mediaIds: [photo] })).status).toBe(400);
  });

  it('wait for their photos before they are submitted', async () => {
    const { lotte, familyId } = await setUp();
    const { mediaId } = (await announce(lotte, familyId)).json<UploadIntent>();
    const { id } = await write(lotte, familyId, { body: 'Zee', mediaIds: [mediaId] });
    expect((await call(lotte, 'POST', `/messages/${id}/submit`)).status).toBe(409);
  });

  it('are only changed by their author, from the latest version', async () => {
    const { lotte, karim, familyId } = await setUp();
    const { id, updatedAt } = await writeAndSubmit(karim, familyId);
    const edit = (by: AuthResponse, body: object) => send(by, 'PATCH', `/messages/${id}`, body);
    expect((await edit(lotte, { updatedAt, body: 'Anders' })).status).toBe(403);
    expect((await edit(karim, { updatedAt, body: '' })).status).toBe(400);
    const changed = await edit(karim, { updatedAt, body: 'Dag lieve oma' });
    expect(changed.json()).toMatchObject({ body: 'Dag lieve oma', status: 'submitted' });
    expect((await edit(karim, { updatedAt, body: 'Te laat' })).status).toBe(409);
  });

  it('can be put aside by the editors and brought back', async () => {
    const { lotte, karim, familyId, tenantId } = await setUp('editor');
    const { id } = await writeAndSubmit(lotte, familyId);
    const archived = await call(karim, 'POST', `/messages/${id}/archive`);
    expect(archived.json<Message>().status).toBe('archived');
    const list = async (status: string) =>
      (
        await call(lotte, 'GET', `/families/${familyId}/messages?status=${status}`)
      ).json<MessagePage>().items.length;
    expect([await list('submitted'), await list('archived')]).toEqual([0, 1]);
    const restored = await call(karim, 'POST', `/messages/${id}/restore`);
    expect(restored.json<Message>().status).toBe('submitted');
    const log = await api.database.auditLog.findMany({
      where: { tenantId, resourceType: 'message' },
      orderBy: { id: 'asc' },
    });
    expect(log.map(({ action }) => action)).toEqual(['message.archived', 'message.restored']);
  });

  it('disappear when deleted, but the row stays', async () => {
    const { lotte, karim, familyId } = await setUp('editor');
    const photo = await readyPhoto(lotte, familyId);
    const { id } = await writeAndSubmit(lotte, familyId, { mediaIds: [photo] });
    expect((await call(karim, 'DELETE', `/messages/${id}`)).status).toBe(403);
    expect((await call(lotte, 'DELETE', `/messages/${id}`)).status).toBe(204);
    for (const path of [`/messages/${id}`, `/media/${photo}`]) {
      expect((await call(lotte, 'GET', path)).status).toBe(404);
    }
    expect(await api.database.message.findUnique({ where: { id } })).toMatchObject({
      status: 'deleted',
      body: '',
    });
  });

  it('do not change once they are in a finished gazette', async () => {
    const { lotte, familyId, tenantId } = await setUp();
    const open = await writeAndSubmit(lotte, familyId, { body: 'Nog open' });
    await publish(open, tenantId, 'review');
    expect((await call(lotte, 'DELETE', `/messages/${open.id}`)).status).toBe(204);

    const message = await writeAndSubmit(lotte, familyId, { body: 'Gedrukt' });
    const edition = await publish(message, tenantId, 'approved');
    const { id, updatedAt } = message;
    const edit = await send(lotte, 'PATCH', `/messages/${id}`, { updatedAt, body: 'Anders' });
    expect(edit.status).toBe(409);
    expect((await call(lotte, 'DELETE', `/messages/${id}`)).status).toBe(409);
    expect((await call(lotte, 'POST', `/messages/${id}/archive`)).status).toBe(200);
    expect(await api.database.edition.findUnique({ where: { id: edition.id } })).toMatchObject({
      contentSnapshot: { messages: [{ body: 'Gedrukt' }] },
    });

    // Withdrawn for a correction, so the words are open again.
    await api.database.edition.update({
      where: { id: edition.id },
      data: { status: 'cancelled' },
    });
    expect((await call(lotte, 'GET', `/messages/${id}`)).json<Message>().canEdit).toBe(true);
  });

  it('cannot be written in an archived family', async () => {
    const { lotte, familyId } = await setUp();
    const { id } = await writeAndSubmit(lotte, familyId);
    await api.database.family.update({ where: { id: familyId }, data: { status: 'archived' } });
    const body = { body: 'Dag' };
    expect((await send(lotte, 'POST', `/families/${familyId}/messages`, body)).status).toBe(409);
    expect((await announce(lotte, familyId)).status).toBe(409);
    expect((await call(lotte, 'DELETE', `/messages/${id}`)).status).toBe(409);
    expect((await call(lotte, 'GET', `/messages/${id}`)).status).toBe(200);
  });

  it('leave no words or signed addresses in the log', async () => {
    const { lotte, familyId } = await setUp();
    await readyPhoto(lotte, familyId);
    await writeAndSubmit(lotte, familyId, { body: 'Geheim recept van oma' });
    const log = api.logs.join('');
    expect(log).not.toContain('Geheim recept');
    expect(log).not.toContain('X-Amz-Signature');
  });
});
