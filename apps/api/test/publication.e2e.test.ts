import { randomUUID } from 'node:crypto';
import type {
  AuthResponse,
  DigitalEdition,
  EditionDetail,
  EditionPage,
  EditionPageArrangements,
  EditionPreview,
  Message,
} from '@fgos/contracts';
import {
  composeLayout,
  contentSnapshotSchema,
  type DocumentReport,
  printSpecFor,
} from '@fgos/publication';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TestApi } from './support.js';

let api: TestApi;
beforeAll(async () => {
  vi.stubEnv('SELLER_NAME', 'Voorbeeld BV');
  vi.stubEnv('SELLER_ADDRESS', 'Dorp 1, 9000 Gent');
  vi.stubEnv('CONTACT_EMAIL', 'vragen@voorbeeld.be');
  vi.stubEnv('CONTACT_PHONE', '');
  api = await TestApi.start();
});
afterAll(async () => {
  await api.close();
  vi.unstubAllEnvs();
});

const get = (by: AuthResponse, path: string) => api.call('GET', path, { token: by.accessToken });
const post = (by: AuthResponse, path: string, body?: object) =>
  api.call('POST', path, { token: by.accessToken, ...(body && { body }) });

/** Lotte manages the family, Karim has the given role, Sofie is from outside. */
async function setUp(role = 'editor') {
  const [lotte, karim, sofie] = await Promise.all([
    api.register('Lotte'),
    api.register('Karim'),
    api.register('Sofie'),
  ]);
  const { id: familyId, tenantId } = await api.createFamily(lotte.accessToken);
  await api.addFamilyMember(familyId, karim.user.id, role);
  const other = await api.createFamily(sofie.accessToken);
  return { lotte, karim, sofie, familyId, tenantId, otherFamilyId: other.id };
}

const addRecipient = (tenantId: string, familyId: string, name = 'Oma', locale = 'nl-BE') =>
  api.database.recipient.create({
    data: { tenantId, familyId, displayName: name, preferredLocale: locale },
  });

async function write(by: AuthResponse, familyId: string, body: string, day = '2027-01-14') {
  const { id } = (await post(by, `/families/${familyId}/messages`, { body })).json<Message>();
  await post(by, `/messages/${id}/submit`);
  await api.database.message.update({
    where: { id },
    data: { submittedAt: new Date(`${day}T12:00:00Z`) },
  });
  return id;
}

const january = { periodStart: '2027-01-01', periodEnd: '2027-01-31' };
async function create(by: AuthResponse, familyId: string, recipientId: string, extra: object = {}) {
  const body = { recipientId, publicationType: 'gazette', ...january, ...extra };
  const response = await post(by, `/families/${familyId}/editions`, body);
  expect(response.status, response.text).toBe(201);
  return response.json<EditionDetail>();
}

async function compose(by: AuthResponse, id: string, body: object = {}) {
  const response = await post(by, `/editions/${id}/compose`, body);
  expect(response.status, response.text).toBe(202);
  return response.json<EditionDetail>();
}

/** What the worker does in the end, for tests that are not about the worker. */
async function pagesArrive(id: string, issues: DocumentReport['issues'] = []) {
  const { contentSnapshot } = await api.database.edition.findUniqueOrThrow({ where: { id } });
  const content = contentSnapshotSchema.parse(contentSnapshot);
  const layout = composeLayout(content, printSpecFor('mock', content.publicationType));
  await api.database.edition.update({
    where: { id },
    data: { status: 'review', layoutSnapshot: layout, updatedAt: new Date() },
  });
  await addDocument(id, 'preview', layout.pages.length, issues);
}
async function addDocument(
  editionId: string,
  documentType: string,
  pageCount = 2,
  issues: DocumentReport['issues'] = [],
) {
  const validationReport: DocumentReport = {
    schema: 1,
    template: 'basis@1',
    issues,
    checks: {
      pageCount,
      pageWidthMm: 210,
      pageHeightMm: 297,
      bleedMm: 0,
      fontsEmbedded: true,
      colorSpace: 'sRGB',
      pdfStandard: null,
    },
  };
  await api.database.generatedDocument.create({
    data: {
      editionId,
      documentType,
      storageKey: `editions/${editionId}/${documentType}-1.pdf`,
      checksumSha256: 'a'.repeat(64),
      pageCount,
      fileSizeBytes: 1_000,
      validationReport,
    },
  });
}

const read = async (by: AuthResponse, id: string) =>
  (await get(by, `/editions/${id}`)).json<EditionDetail>();

async function approve(by: AuthResponse, id: string) {
  const { updatedAt } = await read(by, id);
  return post(by, `/editions/${id}/approve`, { updatedAt });
}

/** An edition with pages to look at. */
async function inReview(issues?: DocumentReport['issues'], role?: string) {
  const family = await setUp(role);
  const oma = await addRecipient(family.tenantId, family.familyId);
  const messageId = await write(family.lotte, family.familyId, 'De tulpen zijn er weer.');
  const { id } = await create(family.lotte, family.familyId, oma.id);
  await compose(family.lotte, id);
  await pagesArrive(id, issues);
  return { ...family, oma, messageId, id };
}

async function rendered(role?: string) {
  const edition = await inReview(undefined, role);
  expect((await approve(edition.lotte, edition.id)).status).toBe(202);
  await addDocument(edition.id, 'digital_pdf');
  await api.database.edition.update({
    where: { id: edition.id },
    data: { status: 'rendered' },
  });
  return edition;
}

const snapshotOf = async (id: string) => {
  const { contentSnapshot } = await api.database.edition.findUniqueOrThrow({ where: { id } });
  return contentSnapshotSchema.parse(contentSnapshot);
};

describe('composing', () => {
  it('makes one edition per recipient, each in their own language', async () => {
    const { lotte, familyId, tenantId } = await setUp();
    const oma = await addRecipient(tenantId, familyId);
    const marcel = await addRecipient(tenantId, familyId, 'Opa Marcel', 'fr-BE');
    await write(lotte, familyId, 'De tulpen zijn er weer.');
    const editions = [];
    for (const { id } of [oma, marcel]) editions.push(await create(lotte, familyId, id));
    for (const { id } of editions) {
      expect(await compose(lotte, id)).toMatchObject({ status: 'composing', messageCount: 1 });
      expect(await api.queuedEdition('compose', id)).toBe(true);
    }
    const [first, second] = await Promise.all(editions.map(({ id }) => snapshotOf(id)));
    expect(first).toMatchObject({
      recipientName: 'Oma',
      locale: 'nl-BE',
      // For the last page, which tells who publishes the gazette.
      publisher: {
        name: 'Voorbeeld BV',
        address: 'Dorp 1, 9000 Gent',
        phone: null,
        email: 'vragen@voorbeeld.be',
      },
    });
    expect(second).toMatchObject({ recipientName: 'Opa Marcel', locale: 'fr-BE' });
    const { items } = (await get(lotte, `/families/${familyId}/editions`)).json<EditionPage>();
    expect(items.map(({ recipient }) => recipient.displayName).sort()).toEqual([
      'Oma',
      'Opa Marcel',
    ]);
    const filtered = await get(lotte, `/families/${familyId}/editions?recipientId=${oma.id}`);
    expect(filtered.json<EditionPage>().items).toHaveLength(1);
  });

  it('keeps what it copied, whatever happens to the message', async () => {
    const { lotte, familyId, messageId, id } = await inReview();
    const before = await snapshotOf(id);
    const { updatedAt } = (await get(lotte, `/messages/${messageId}`)).json<Message>();
    const edit = await api.call('PATCH', `/messages/${messageId}`, {
      token: lotte.accessToken,
      body: { updatedAt, body: 'De rozen zijn er weer.' },
    });
    expect(edit.status).toBe(200);
    expect(await snapshotOf(id)).toEqual(before);
    expect(before.messages[0]?.text).toBe('De tulpen zijn er weer.');
    await write(lotte, familyId, 'Nog een bericht.', '2027-01-15');
    expect(await read(lotte, id)).toMatchObject({ outdated: true, newMessageCount: 1 });
    expect((await approve(lotte, id)).status).toBe(409);

    // Also not behind the back of the API.
    const change = { contentSnapshot: { messages: [] } };
    const attempt = api.database.edition.update({ where: { id }, data: change });
    await expect(attempt).rejects.toThrow(/never changes/);

    const next = await compose(lotte, id, { title: 'Lente' });
    expect(next).toMatchObject({ version: 2, title: 'Lente', messageCount: 2 });
    expect(next.id).not.toBe(id);
    expect((await snapshotOf(next.id)).messages[0]?.text).toBe('De rozen zijn er weer.');
    expect(await read(lotte, id)).toMatchObject({ status: 'cancelled', version: 1 });
    expect(await snapshotOf(id)).toEqual(before);
    const { items } = (await get(lotte, `/families/${familyId}/editions`)).json<EditionPage>();
    expect(items.map((item) => item.id)).toEqual([next.id]);
  });

  it('takes the days of the family and only what was submitted', async () => {
    const { lotte, familyId, tenantId } = await setUp();
    const { id: recipientId } = await addRecipient(tenantId, familyId);
    const first = await write(lotte, familyId, 'Net nieuwjaar');
    // In Brussels this already is the first of January.
    await api.database.message.update({
      where: { id: first },
      data: { submittedAt: new Date('2026-12-31T23:30:00Z') },
    });
    await write(lotte, familyId, 'Te laat', '2027-02-01');
    await post(lotte, `/families/${familyId}/messages`, { body: 'Nog een klad' });
    const { id } = await create(lotte, familyId, recipientId);
    await compose(lotte, id);
    expect((await snapshotOf(id)).messages).toMatchObject([{ id: first, date: '2027-01-01' }]);

    const empty = await create(lotte, familyId, recipientId, {
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
    });
    expect((await post(lotte, `/editions/${empty.id}/compose`, {})).status).toBe(409);
    expect((await read(lotte, empty.id)).status).toBe('draft');
  });

  it('prints a translation only when a person approved it', async () => {
    const { lotte, familyId, tenantId } = await setUp();
    const { id: recipientId } = await addRecipient(tenantId, familyId, 'Opa', 'fr-BE');
    const ids = [
      await write(lotte, familyId, 'Goedgekeurd'),
      await write(lotte, familyId, 'Machine', '2027-01-15'),
      await write(lotte, familyId, 'Verouderd', '2027-01-16'),
    ];
    for (const [index, messageId] of ids.entries()) {
      const approved = index !== 1;
      await api.database.messageTranslation.create({
        data: {
          messageId,
          locale: 'fr-BE',
          version: 1,
          status: 'ready',
          translatedBody: `Traduit ${index}`,
          sourceLocale: 'nl-BE',
          sourceBody: ['Goedgekeurd', 'Machine', 'Een oudere tekst'][index] ?? '',
          provider: 'mock',
          requestedBy: lotte.user.id,
          completedAt: new Date(),
          ...(approved && {
            reviewStatus: 'approved',
            reviewedBy: lotte.user.id,
            reviewedAt: new Date(),
          }),
        },
      });
    }
    const { id } = await create(lotte, familyId, recipientId);
    await compose(lotte, id);
    expect((await snapshotOf(id)).messages).toMatchObject([
      { text: 'Traduit 0', textLocale: 'fr-BE', original: { text: 'Goedgekeurd' } },
      { text: 'Machine', textLocale: 'nl-BE', original: null },
      { text: 'Verouderd', textLocale: 'nl-BE', original: null },
    ]);
  });

  it('follows the layout suggestions that someone accepted, and no others', async () => {
    const { lotte, familyId, tenantId } = await setUp();
    const { id: recipientId } = await addRecipient(tenantId, familyId);
    const messageId = await write(lotte, familyId, 'De tulpen zijn er weer.');
    const period = {
      periodStart: new Date(january.periodStart),
      periodEnd: new Date(january.periodEnd),
    };
    const decided = { decidedBy: lotte.user.id, decidedAt: new Date() };
    await api.database.layoutRun.create({
      data: {
        tenantId,
        familyId,
        recipientId,
        ...period,
        locale: 'nl-BE',
        messageIds: [messageId],
        status: 'ready',
        provider: 'mock',
        completedAt: new Date(),
        requestedBy: lotte.user.id,
        suggestions: {
          create: [
            {
              kind: 'headline',
              sortOrder: 0,
              proposal: { kind: 'headline', messageId, text: 'De tulpen' },
              status: 'accepted',
              ...decided,
            },
            {
              kind: 'template',
              sortOrder: 1,
              proposal: { kind: 'template', template: 'photo_first' },
              status: 'rejected',
              ...decided,
            },
          ],
        },
      },
    });
    const { id } = await create(lotte, familyId, recipientId);
    await compose(lotte, id);
    expect((await snapshotOf(id)).choices).toMatchObject({
      template: 'even',
      headline: { messageId, text: 'De tulpen' },
    });
  });

  it('lets two people make one gazette, not two', async () => {
    const { lotte, karim, familyId, tenantId } = await setUp();
    const { id: recipientId } = await addRecipient(tenantId, familyId);
    const body = { recipientId, publicationType: 'gazette', ...january };
    const path = `/families/${familyId}/editions`;
    const answers = await Promise.all([post(lotte, path, body), post(karim, path, body)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    const yearbook = { ...body, publicationType: 'yearbook' };
    expect((await post(karim, path, yearbook)).status).toBe(201);
    expect((await post(karim, path, { ...body, periodEnd: '2026-01-01' })).status).toBe(400);
  });
});

/** A gazette with enough photos for more than one way to hang them, and its pages. */
async function withPhotos() {
  const family = await setUp();
  const { lotte, familyId, tenantId } = family;
  const oma = await addRecipient(tenantId, familyId);
  for (let at = 0; at < 9; at += 1) {
    const day = `2027-01-${String(at + 10)}`;
    const messageId = await write(lotte, familyId, `Foto ${at} van de tuin.`, day);
    const id = randomUUID();
    await api.database.mediaAsset.create({
      data: {
        id,
        tenantId,
        familyId,
        uploadedBy: lotte.user.id,
        storageKey: `media/${id}`,
        originalFilename: 'foto',
        mimeType: 'image/jpeg',
        sizeBytes: 1_000,
        processingStatus: 'ready',
        width: at % 2 ? 3_000 : 4_000,
        height: at % 2 ? 4_000 : 3_000,
        checksumSha256: 'x',
        messageMedia: { create: { messageId, sortOrder: 0 } },
      },
    });
  }
  const { id } = await create(lotte, familyId, oma.id);
  await compose(lotte, id);
  await pagesArrive(id);
  const { pages } = (await get(lotte, `/editions/${id}/preview`)).json<EditionPreview>();
  const page = pages.find(({ canArrange, number }) => canArrange && number > 1)?.number ?? 0;
  expect(page).toBeGreaterThan(1);
  return { ...family, oma, id, page };
}
const arrangementsOf = async (by: AuthResponse, id: string, page: number) =>
  (await get(by, `/editions/${id}/pages/${page}/arrangements`)).json<EditionPageArrangements>();
const arrange = (by: AuthResponse, id: string, page: number, body: object) =>
  api.call('PUT', `/editions/${id}/pages/${page}/arrangement`, { token: by.accessToken, body });

describe('arranging a page', () => {
  it('shows every arrangement that fits, with each photo in its own shape', async () => {
    const { lotte, id, page } = await withPhotos();
    const found = await arrangementsOf(lotte, id, page);
    expect(found).toMatchObject({ page, widthMm: 210, heightMm: 297 });
    expect(found.arrangement).toBe(found.automatic);
    expect(found.options.length).toBeGreaterThan(1);
    expect(found.photos).toHaveLength(found.photoCount);
    for (const { sketch } of found.options) {
      expect(sketch.photos).toHaveLength(found.photoCount);
      for (const { w, h } of sketch.photos) {
        expect([0.75, 1.333]).toContainEqual(expect.closeTo(w / h, 2));
      }
    }
    // The last page tells who made the gazette, and hangs in one way only.
    expect((await get(lotte, `/editions/${id}/pages/${found.pageCount}/arrangements`)).status).toBe(
      404,
    );
    expect((await get(lotte, `/editions/${id}/pages/99/arrangements`)).status).toBe(404);
    expect((await get(lotte, `/editions/${id}/pages/x/arrangements`)).status).toBe(400);
  });

  it('makes a next version with one page changed, and keeps the choice when composed again', async () => {
    const { lotte, id, page } = await withPhotos();
    const before = await arrangementsOf(lotte, id, page);
    const other = before.options.find(({ arrangement }) => arrangement !== before.automatic);
    const arrangement = other?.arrangement;
    const { updatedAt } = await read(lotte, id);
    const response = await arrange(lotte, id, page, { arrangement, updatedAt });
    expect(response.status, response.text).toBe(202);
    const next = response.json<EditionDetail>();
    expect(next).toMatchObject({ version: 2, status: 'composing', messageCount: 9 });
    expect(await api.queuedEdition('compose', next.id)).toBe(true);
    expect((await read(lotte, id)).status).toBe('cancelled');
    const [old, copy] = await Promise.all([snapshotOf(id), snapshotOf(next.id)]);
    expect({ ...copy, choices: null }).toEqual({ ...old, choices: null });
    expect(copy.choices.arrangements).toMatchObject([{ arrangement, part: 0 }]);
    expect(await api.database.editionMedia.count({ where: { editionId: next.id } })).toBe(9);

    await pagesArrive(next.id);
    const after = await arrangementsOf(lotte, next.id, page);
    expect(after).toMatchObject({ arrangement, automatic: before.automatic });

    // The same messages are on this page, so it still hangs as somebody chose.
    const again = await compose(lotte, next.id, { title: 'Ons nieuws' });
    await pagesArrive(again.id);
    expect((await arrangementsOf(lotte, again.id, page)).arrangement).toBe(arrangement);

    const current = await read(lotte, again.id);
    const back = { arrangement: null, updatedAt: current.updatedAt };
    const automatic = (await arrange(lotte, again.id, page, back)).json<EditionDetail>();
    expect((await snapshotOf(automatic.id)).choices.arrangements).toEqual([]);
    const recorded = { action: 'edition.arranged', resourceId: next.id };
    expect(await api.database.auditLog.count({ where: recorded })).toBe(1);
    // Makes all the pages three times, which takes long on a busy machine.
  }, 20_000);

  it('makes nothing new when nothing changes, and refuses what does not fit or is old', async () => {
    const { lotte, id, page } = await withPhotos();
    const { automatic, options } = await arrangementsOf(lotte, id, page);
    const { updatedAt } = await read(lotte, id);
    for (const arrangement of [automatic, null]) {
      const same = await arrange(lotte, id, page, { arrangement, updatedAt });
      expect(same.json<EditionDetail>()).toMatchObject({ id, version: 1, status: 'review' });
    }
    const offered = options.map(({ arrangement }) => arrangement);
    const missing = ['wall', 'mixed', 'down', 'large', 'reading'].find(
      (name) => !(offered as string[]).includes(name),
    );
    const refused = [
      [{ arrangement: missing, updatedAt }, 409],
      [{ arrangement: 'upside-down', updatedAt }, 400],
      [{ arrangement: automatic }, 400],
      [{ arrangement: automatic, updatedAt: '2026-01-01T00:00:00.000Z' }, 409],
    ] as const;
    for (const [body, status] of refused) {
      expect((await arrange(lotte, id, page, body)).status).toBe(status);
    }
    expect((await approve(lotte, id)).status).toBe(202);
    const late = await read(lotte, id);
    expect(
      (await arrange(lotte, id, page, { arrangement: null, updatedAt: late.updatedAt })).status,
    ).toBe(409);
  });

  it('is only for who makes the gazette of this family', async () => {
    const { lotte, sofie, familyId, id, page } = await withPhotos();
    const { updatedAt } = await read(lotte, id);
    const noor = await api.register('Noor');
    await api.addFamilyMember(familyId, noor.user.id, 'reader');
    const body = { arrangement: 'mixed', updatedAt };
    for (const [by, status] of [
      [sofie, 404],
      [noor, 403],
    ] as const) {
      expect((await get(by, `/editions/${id}/pages/${page}/arrangements`)).status).toBe(status);
      expect((await arrange(by, id, page, body)).status).toBe(status);
    }
    expect((await read(lotte, id)).version).toBe(1);
  });
});

describe('approving', () => {
  it('freezes the version and hands it to the worker', async () => {
    const { lotte, karim, messageId, tenantId, id } = await inReview();
    const old = await read(karim, id);
    await api.database.edition.update({ where: { id }, data: { updatedAt: new Date() } });
    const stale = { updatedAt: old.updatedAt };
    expect((await post(karim, `/editions/${id}/approve`, stale)).status).toBe(409);

    const response = await approve(karim, id);
    expect(response.status, response.text).toBe(202);
    expect(response.json<EditionDetail>()).toMatchObject({ status: 'approved', canCompose: false });
    expect(await api.queuedEdition('render', id)).toBe(true);
    const message = (await get(lotte, `/messages/${messageId}`)).json<Message>();
    expect(message).toMatchObject({ canEdit: false, canDelete: false });
    expect((await post(karim, `/editions/${id}/compose`, {})).status).toBe(409);
    expect((await post(karim, `/editions/${id}/cancel`)).status).toBe(409);
    const actions = await api.database.auditLog.findMany({
      where: { tenantId, resourceType: 'edition' },
      orderBy: { id: 'asc' },
    });
    expect(actions.map(({ action }) => action)).toEqual([
      'edition.created',
      'edition.composed',
      'edition.approved',
    ]);
    expect(api.logs.join('')).not.toContain('tulpen');
  });

  it('is refused while a page has an error, and allowed with a warning', async () => {
    const issue = { page: 1, messageId: null, mediaId: null, dpi: null };
    const broken = await inReview([{ ...issue, code: 'photo_missing', severity: 'error' }]);
    expect((await approve(broken.lotte, broken.id)).status).toBe(409);
    const blurred = { ...issue, code: 'photo_low_resolution', severity: 'warning' } as const;
    const fine = await inReview([{ ...blurred, dpi: 90 }]);
    expect((await read(fine.lotte, fine.id)).issues).toMatchObject([{ dpi: 90 }]);
    expect((await approve(fine.lotte, fine.id)).status).toBe(202);
  });

  it('tries the files again after a failure, without a new approval', async () => {
    const { lotte, id } = await inReview();
    expect((await post(lotte, `/editions/${id}/render`)).status).toBe(409);
    await approve(lotte, id);
    await api.database.edition.update({
      where: { id },
      data: { status: 'failed', failure: 'unavailable' },
    });
    expect(await read(lotte, id)).toMatchObject({ canRender: true, canCompose: false });
    const again = await post(lotte, `/editions/${id}/render`);
    expect(again.json<EditionDetail>()).toMatchObject({ status: 'approved', failure: null });
    expect(await api.queuedEdition('render', id)).toBe(true);
  });
});

describe('reopening', () => {
  it('is for an admin, is recorded, and starts a new version', async () => {
    const { lotte, karim, messageId, tenantId, id } = await rendered();
    expect((await post(karim, `/editions/${id}/reopen`)).status).toBe(403);
    const before = await snapshotOf(id);
    const response = await post(lotte, `/editions/${id}/reopen`);
    expect(response.status, response.text).toBe(201);
    const next = response.json<EditionDetail>();
    expect(next).toMatchObject({ status: 'draft', version: 2, composedAt: null, pageCount: null });
    expect(await read(lotte, id)).toMatchObject({ status: 'cancelled' });
    expect(await snapshotOf(id)).toEqual(before);
    expect((await get(lotte, `/messages/${messageId}`)).json<Message>().canEdit).toBe(true);
    expect((await post(lotte, `/editions/${id}/reopen`)).status).toBe(409);
    const [last] = await api.database.auditLog.findMany({
      where: { tenantId, action: 'edition.reopened' },
    });
    expect(last).toMatchObject({ resourceId: id, metadata: { next: next.id } });
  });

  it('leaves what was delivered as it is', async () => {
    const { lotte, karim, messageId, id } = await rendered('reader');
    await api.database.edition.update({ where: { id }, data: { status: 'delivered' } });
    expect((await post(lotte, `/editions/${id}/reopen`)).status).toBe(201);
    expect((await read(karim, id)).status).toBe('delivered');
    expect((await get(lotte, `/messages/${messageId}`)).json<Message>().canEdit).toBe(false);
  });
});

describe('access', () => {
  const actions = ['compose', 'approve', 'render', 'cancel', 'reopen'];

  it('ends at the family, also for the files', async () => {
    const { lotte, sofie, familyId, otherFamilyId, oma, id } = await rendered();
    const answers = await Promise.all([
      get(sofie, `/families/${familyId}/editions`),
      get(sofie, `/editions/${id}`),
      get(sofie, `/editions/${id}/preview`),
      get(sofie, `/editions/${id}/digital`),
      ...actions.map((action) => post(sofie, `/editions/${id}/${action}`, {})),
      // Her own family, with a recipient of another.
      post(sofie, `/families/${otherFamilyId}/editions`, {
        recipientId: oma.id,
        publicationType: 'gazette',
        ...january,
      }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
    const foreign = `/families/${otherFamilyId}/editions?cursor=${id}`;
    expect((await get(sofie, foreign)).status).toBe(400);
    expect((await api.call('GET', `/editions/${id}/digital`)).status).toBe(401);
    expect((await get(lotte, `/editions/${id}/digital`)).status).toBe(200);
  });

  it.each(['contributor', 'reader'])('lets a %s read only what is finished', async (role) => {
    const { lotte, karim, familyId, oma, id } = await inReview(undefined, role);
    const list = async () =>
      (await get(karim, `/families/${familyId}/editions`)).json<EditionPage>().items;
    expect(await list()).toEqual([]);
    expect((await get(karim, `/editions/${id}`)).status).toBe(404);
    for (const action of actions) {
      expect((await post(karim, `/editions/${id}/${action}`, {})).status).toBe(403);
    }
    const body = { recipientId: oma.id, publicationType: 'special', ...january };
    expect((await post(karim, `/families/${familyId}/editions`, body)).status).toBe(403);

    await approve(lotte, id);
    await addDocument(id, 'digital_pdf');
    await api.database.edition.update({ where: { id }, data: { status: 'rendered' } });
    expect(await list()).toMatchObject([{ id, canReopen: false, canCompose: false }]);
    expect((await get(karim, `/editions/${id}/preview`)).status).toBe(403);
    const digital = (await get(karim, `/editions/${id}/digital`)).json<DigitalEdition>();
    expect(digital.pages).toHaveLength(4);
    expect(digital.url).toContain('X-Amz-Signature');
  });

  it('follows the agreement with a care organization', async () => {
    const { lotte, sofie, familyId } = await setUp();
    await write(lotte, familyId, 'Dag oma');
    const tenantId = await api.createTenant(sofie.accessToken, 'care_organization');
    const { id: organizationId } = await api.database.organization.findFirstOrThrow({
      where: { tenantId },
    });
    const site = await api.database.organizationSite.create({
      data: { organizationId, name: 'Huis' },
    });
    const resident = await api.database.recipient.create({
      data: {
        tenantId,
        organizationId,
        siteId: site.id,
        displayName: 'Jeanne',
        consentGivenBy: 'resident',
        consentRecordedAt: new Date(),
        consentRecordedBy: sofie.user.id,
      },
    });
    const body = { recipientId: resident.id, publicationType: 'gazette', ...january };
    expect((await post(lotte, `/families/${familyId}/editions`, body)).status).toBe(404);

    const link = await api.database.residentFamilyLink.create({
      data: {
        recipientId: resident.id,
        familyId,
        consentedBy: lotte.user.id,
        consentedAt: new Date(),
        consentVersion: '2027-01',
      },
    });
    const { id } = await create(lotte, familyId, resident.id);
    await compose(lotte, id);
    await pagesArrive(id);
    // The organization itself does not get to see what the family makes.
    expect((await get(sofie, `/editions/${id}`)).status).toBe(404);

    await api.database.residentFamilyLink.update({
      where: { id: link.id },
      data: { status: 'revoked' },
    });
    expect((await approve(lotte, id)).status).toBe(404);
  });

  it('gives short-lived addresses, and none before the pages exist', async () => {
    const { lotte, familyId, tenantId } = await setUp();
    const { id: recipientId } = await addRecipient(tenantId, familyId);
    await write(lotte, familyId, 'Dag oma');
    const { id } = await create(lotte, familyId, recipientId);
    expect((await get(lotte, `/editions/${id}/preview`)).status).toBe(409);
    await compose(lotte, id);
    await pagesArrive(id);
    const preview = (await get(lotte, `/editions/${id}/preview`)).json<EditionPreview>();
    expect(preview.pages.map(({ number }) => number)).toEqual([1, 2, 3, 4]);
    expect((await read(lotte, id)).coverUrl).toContain('/1.webp?');
    expect((await get(lotte, `/editions/${id}/digital`)).status).toBe(409);
    expect(api.logs.join('')).not.toContain('X-Amz-Signature');
  });
});

it('pages through the list, latest period first', async () => {
  const { lotte, familyId, tenantId } = await setUp();
  const { id: recipientId } = await addRecipient(tenantId, familyId);
  const made: string[] = [];
  for (const month of ['01', '02', '03']) {
    const period = { periodStart: `2026-${month}-01`, periodEnd: `2026-${month}-28` };
    made.unshift((await create(lotte, familyId, recipientId, period)).id);
  }
  const path = `/families/${familyId}/editions?limit=2`;
  const first = (await get(lotte, path)).json<EditionPage>();
  const second = (await get(lotte, `${path}&cursor=${first.nextCursor}`)).json<EditionPage>();
  expect([...first.items, ...second.items].map(({ id }) => id)).toEqual(made);
  expect(second.nextCursor).toBeNull();
});
