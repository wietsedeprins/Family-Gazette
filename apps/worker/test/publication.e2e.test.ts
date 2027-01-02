import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadWorkerEnv } from '@fgos/config';
import { createDatabase, type PrismaClient } from '@fgos/database';
import { COMPOSE_EDITION, pageImageKey, type PublicationType, variantKey } from '@fgos/domain';
import { type ObjectStorage, S3ObjectStorage } from '@fgos/integrations';
import {
  type ContentMessage,
  contentSnapshotSchema,
  documentReportSchema,
  layoutSnapshotSchema,
} from '@fgos/publication';
import { Queue } from 'bullmq';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { draw } from '../src/browser.js';
import { cleanUpMedia } from '../src/media.js';
import { InvalidPages } from '../src/pdf.js';
import {
  composeEdition,
  type PublicationServices,
  releaseLostEditions,
  renderEdition,
} from '../src/publication.js';
import { createPublicationWorker } from '../src/publication-queue.js';

if (existsSync('../../.env')) process.loadEnvFile('../../.env');

// A real browser draws every page here, which takes seconds on a slow machine.
vi.setConfig({ testTimeout: 30_000 });

const env = loadWorkerEnv();
let database: PrismaClient;
let storage: ObjectStorage;
let services: PublicationServices;
let owner: { tenantId: string; familyId: string };
let userId: string;
let recipientId: string;
/** Each edition has a period of its own, because a recipient has one open edition per period. */
let day = 0;

beforeAll(async () => {
  database = createDatabase(env.DATABASE_URL);
  storage = S3ObjectStorage.fromEnv(env);
  services = { database, storage, printProvider: 'mock', browserPath: env.PDF_BROWSER_PATH };
  const user = await database.user.create({
    data: { email: `${randomUUID()}@voorbeeld.be`, displayName: 'Lotte' },
  });
  userId = user.id;
  const tenant = await database.tenant.create({
    data: { name: 'Test', slug: randomUUID(), tenantType: 'consumer' },
  });
  const family = await database.family.create({
    data: { tenantId: tenant.id, name: 'Test', slug: 'test', createdBy: user.id },
  });
  owner = { tenantId: tenant.id, familyId: family.id };
  const recipient = await database.recipient.create({ data: { ...owner, displayName: 'Oma' } });
  recipientId = recipient.id;
});
afterAll(async () => {
  // Also proves that a whole family can go, editions included.
  await database.tenant.delete({ where: { id: owner.tenantId } });
  await database.user.delete({ where: { id: userId } });
  await database.$disconnect();
});

async function photo(width = 1_600, height = 1_200) {
  const id = randomUUID();
  const body = await sharp({ create: { width, height, channels: 3, background: '#2f7d6b' } })
    .jpeg()
    .toBuffer();
  await storage.write(variantKey(id, 'print'), body, 'image/jpeg');
  await database.mediaAsset.create({
    data: {
      id,
      ...owner,
      uploadedBy: userId,
      storageKey: `media/${id}`,
      originalFilename: 'foto',
      mimeType: 'image/jpeg',
      sizeBytes: body.length,
      processingStatus: 'ready',
      width,
      height,
      checksumSha256: 'x',
    },
  });
  return { mediaId: id, width, height };
}

const message = (change: Partial<ContentMessage> = {}): ContentMessage => ({
  id: randomUUID(),
  authorName: 'Karim',
  messageType: 'family_update',
  date: '2027-01-14',
  text: 'De tulpen zijn er weer. <script>document.title = "x"</script>',
  textLocale: 'nl-BE',
  original: null,
  photos: [],
  ...change,
});

/** An edition as it is after the API composed it. */
async function composing(
  messages: ContentMessage[],
  publicationType: PublicationType = 'gazette',
  birthdays: { name: string; date: string; age: number | null }[] = [],
) {
  const moment = new Date(Date.UTC(2027, 0, (day += 1)));
  const contentSnapshot = contentSnapshotSchema.parse({
    schema: 1,
    publicationType,
    title: null,
    locale: 'nl-BE',
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    familyName: 'Familie Peeters',
    recipientName: 'Oma',
    grouping: 'month',
    messages,
    birthdays,
    choices: { template: 'even', pages: null, headline: null, crops: [] },
  });
  const { id } = await database.edition.create({
    data: {
      ...owner,
      recipientId,
      publicationType,
      periodStart: moment,
      periodEnd: moment,
      status: 'composing',
      contentSnapshot,
      composedAt: new Date(),
      createdBy: userId,
      editionMedia: {
        create: messages.flatMap(({ photos }) =>
          photos.map(({ mediaId }) => ({ mediaAssetId: mediaId })),
        ),
      },
    },
  });
  return id;
}

const approve = (id: string) =>
  database.edition.update({
    where: { id },
    data: { status: 'approved', approvedAt: new Date(), approvedBy: userId },
  });
const stored = (id: string) => database.edition.findUniqueOrThrow({ where: { id } });
async function documentOf(editionId: string, documentType: string) {
  const row = await database.generatedDocument.findUniqueOrThrow({
    where: { editionId_documentType: { editionId, documentType } },
  });
  const file = await storage.read(row.storageKey);
  return { ...row, file, report: documentReportSchema.parse(row.validationReport) };
}

const mm = (points: number) => Math.round((points * 25.4 * 10) / 72) / 10;

describe('composing', () => {
  it('makes pages to look at, with the right size and everything that was found', async () => {
    const id = await composing([
      message({ photos: [await photo()] }),
      message({ photos: [await photo(300, 200)] }),
    ]);
    await composeEdition(services, id);
    const edition = await stored(id);
    expect(edition.status).toBe('review');
    const layout = layoutSnapshotSchema.parse(edition.layoutSnapshot);

    const preview = await documentOf(id, 'preview');
    expect(preview.checksumSha256).toBe(createHash('sha256').update(preview.file).digest('hex'));
    expect(Number(preview.fileSizeBytes)).toBe(preview.file.length);
    const pdf = await PDFDocument.load(preview.file, { updateMetadata: false });
    expect(pdf.getPageCount()).toBe(layout.pages.length);
    expect(preview.pageCount).toBe(layout.pages.length);
    expect(pdf.getTitle()).toBe('Voor Oma');
    for (const page of pdf.getPages()) {
      expect([mm(page.getWidth()), mm(page.getHeight())]).toEqual([210, 297]);
    }
    expect(preview.report.issues).toMatchObject([
      { code: 'photo_low_resolution', severity: 'warning' },
    ]);
    expect(preview.report.checks).toMatchObject({ bleedMm: 0, pdfStandard: null });
    const picture = await storage.read(pageImageKey(preview.storageKey, 1));
    expect(await sharp(picture).metadata()).toMatchObject({ format: 'webp', width: 1_191 });
  });

  it('shows a photo to its last corner, whatever its shape', async () => {
    const [width, height] = [1_601, 703];
    const corner = (left: number, top: number, background: string) => ({
      input: { create: { width: 60, height: 60, channels: 3 as const, background } },
      left,
      top,
    });
    const taken = await photo(width, height);
    const body = await sharp({ create: { width, height, channels: 3, background: '#2f7d6b' } })
      .composite([
        corner(0, 0, '#ff0000'),
        corner(width - 60, 0, '#0000ff'),
        corner(0, height - 60, '#ffff00'),
        corner(width - 60, height - 60, '#ff00ff'),
      ])
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .toBuffer();
    await storage.write(variantKey(taken.mediaId, 'print'), body, 'image/jpeg');
    const id = await composing([message({ text: 'Kijk.', photos: [taken] })]);
    await composeEdition(services, id);
    const layout = layoutSnapshotSchema.parse((await stored(id)).layoutSnapshot);
    const [placed] = layout.pages.flatMap(({ cards }) => cards.flatMap(({ photos }) => photos));
    if (!placed) throw new Error('The photo is on no page.');
    const { storageKey } = await documentOf(id, 'preview');
    const { data, info } = await sharp(await storage.read(pageImageKey(storageKey, 1)))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const scale = info.width / 210;
    const at = (x: number, y: number) => {
      const from = (Math.round(y * scale) * info.width + Math.round(x * scale)) * info.channels;
      return [...data.subarray(from, from + 3)].map((value) => (value > 127 ? 1 : 0));
    };
    const { x, y, w, h } = placed;
    expect([
      at(x + 1, y + 1),
      at(x + w - 1, y + 1),
      at(x + 1, y + h - 1),
      at(x + w - 1, y + h - 1),
    ]).toEqual([
      [1, 0, 0],
      [0, 0, 1],
      [1, 1, 0],
      [1, 0, 1],
    ]);
  });

  it('has a page with the birthdays in the gazette, and none in the yearbook', async () => {
    const birthdays = [
      { name: 'Noor', date: '2027-01-11', age: 6 },
      { name: 'Oma Jeanne', date: '2027-01-19', age: null },
      { name: 'Karim', date: '2027-02-19', age: 41 },
    ];
    const gazette = await composing([message()], 'gazette', birthdays);
    const yearbook = await composing([message()], 'yearbook', birthdays);
    await composeEdition(services, gazette);
    await composeEdition(services, yearbook);
    const pages = async (id: string) =>
      layoutSnapshotSchema.parse((await stored(id)).layoutSnapshot).pages;
    const drawn = (await pages(gazette)).filter(({ kind }) => kind === 'birthdays');
    expect(drawn).toHaveLength(1);
    expect(JSON.stringify(drawn)).toContain('Noor');
    expect(JSON.stringify(drawn)).toContain('Oma Jeanne');
    const bells = (await pages(gazette)).find(({ kind }) => kind === 'belfry')?.bells;
    expect(bells).toEqual([{ when: '19 februari', title: 'Karim wordt 41' }]);
    for (const kind of ['birthdays', 'belfry']) {
      expect((await pages(yearbook)).some((page) => page.kind === kind)).toBe(false);
    }
    // The birthdays, and after them who made the gazette.
    expect((await pages(gazette)).at(-1)?.kind).toBe('colophon');
    const { file } = await documentOf(gazette, 'preview');
    expect((await PDFDocument.load(file)).getPageCount()).toBe((await pages(gazette)).length);
  });

  it('points out a photo that is gone, and still shows the rest', async () => {
    const gone = await photo();
    await storage.remove([variantKey(gone.mediaId, 'print')]);
    const text = message({ photos: [gone] });
    const id = await composing([text]);
    await composeEdition(services, id);
    const { report } = await documentOf(id, 'preview');
    expect(report.issues).toEqual([
      {
        code: 'photo_missing',
        severity: 'error',
        page: 1,
        messageId: text.id,
        mediaId: gone.mediaId,
        dpi: null,
      },
    ]);
    expect((await stored(id)).status).toBe('review');
  });

  it('does nothing twice, also when two workers start at once', async () => {
    const id = await composing([message()]);
    await Promise.all([composeEdition(services, id), composeEdition(services, id)]);
    const first = await documentOf(id, 'preview');
    await composeEdition(services, id);
    expect((await documentOf(id, 'preview')).id).toBe(first.id);
    expect(await database.generatedDocument.count({ where: { editionId: id } })).toBe(1);
  });

  it('makes a square yearbook with a cover and contents, in sheets of four', async () => {
    const id = await composing(
      [
        message({ date: '2027-01-14', photos: [await photo()] }),
        message({ date: '2027-02-03', text: 'Sneeuw!' }),
      ],
      'yearbook',
    );
    await composeEdition(services, id);
    const { pages } = layoutSnapshotSchema.parse((await stored(id)).layoutSnapshot);
    expect(pages.slice(0, 2).map(({ kind }) => kind)).toEqual(['cover', 'contents']);
    expect(pages[1]?.entries.map(({ title }) => title)).toEqual(['Januari', 'Februari']);
    const { file } = await documentOf(id, 'preview');
    const pdf = await PDFDocument.load(file);
    expect(pdf.getPageCount() % 4).toBe(0);
    expect(mm(pdf.getPage(0).getWidth())).toBe(210);
    expect(mm(pdf.getPage(0).getHeight())).toBe(210);
  });
});

describe('making the files', () => {
  it('publishes exactly what was approved, and adds room to cut for print', async () => {
    const id = await composing([message({ photos: [await photo()] })]);
    await composeEdition(services, id);
    await renderEdition(services, id);
    expect(await database.generatedDocument.count({ where: { editionId: id } })).toBe(1);

    await approve(id);
    await renderEdition(services, id);
    expect((await stored(id)).status).toBe('rendered');
    const [preview, digital, print] = await Promise.all([
      documentOf(id, 'preview'),
      documentOf(id, 'digital_pdf'),
      documentOf(id, 'print_pdf'),
    ]);
    expect(digital.checksumSha256).toBe(preview.checksumSha256);
    expect(digital.storageKey).not.toBe(preview.storageKey);
    const page = (await PDFDocument.load(print.file)).getPage(0);
    expect([mm(page.getWidth()), mm(page.getHeight())]).toEqual([216, 303]);
    const trim = page.getTrimBox();
    expect([trim.x, trim.width, trim.height].map(mm)).toEqual([3, 210, 297]);
    expect(print.report.checks).toMatchObject({ bleedMm: 3, pageWidthMm: 216 });
    const change = { storageKey: 'anders' };
    await expect(
      database.generatedDocument.update({ where: { id: print.id }, data: change }),
    ).rejects.toThrow(/never changes/);
  });

  it('goes on where an earlier attempt stopped', async () => {
    const id = await composing([message()]);
    await composeEdition(services, id);
    await approve(id);
    const write = vi.fn(async (...[key, ...rest]: Parameters<ObjectStorage['write']>) => {
      if (key.includes('print_pdf')) throw new Error('storage is away');
      return storage.write(key, ...rest);
    });
    const shaky = new Proxy(storage, {
      get: (target, name) => {
        if (name === 'write') return write;
        const value: unknown = Reflect.get(target, name);
        return typeof value === 'function' ? (value.bind(target) as unknown) : value;
      },
    });
    await expect(renderEdition({ ...services, storage: shaky }, id)).rejects.toThrow('away');
    expect((await stored(id)).status).toBe('approved');
    const digital = await documentOf(id, 'digital_pdf');
    await renderEdition(services, id);
    expect((await stored(id)).status).toBe('rendered');
    expect((await documentOf(id, 'digital_pdf')).id).toBe(digital.id);
  });

  it('never prints a hole where a photo was', async () => {
    const kept = await photo();
    const id = await composing([message({ photos: [kept] })]);
    await composeEdition(services, id);
    await approve(id);
    await storage.remove([variantKey(kept.mediaId, 'print')]);
    await expect(renderEdition(services, id)).rejects.toThrow(InvalidPages);
  });
});

describe('the queue', () => {
  it('tries again, and then leaves the edition so that it can be asked again', async () => {
    const id = await composing([message()]);
    const name = `test-${randomUUID()}`;
    const queue = new Queue(name, { connection: { url: env.REDIS_URL } });
    const worker = createPublicationWorker(
      env.REDIS_URL,
      { ...services, browserPath: '/nowhere/chromium' },
      name,
    );
    worker.on('error', () => undefined);
    let failures = 0;
    worker.on('failed', () => (failures += 1));
    try {
      await queue.add(COMPOSE_EDITION, { editionId: id }, { attempts: 2, backoff: 1 });
      await vi.waitFor(() => expect(failures).toBe(2), { timeout: 10_000 });
      expect(await stored(id)).toMatchObject({ status: 'failed', failure: 'unavailable' });
    } finally {
      await worker.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });

  it('lets go of work that got lost', async () => {
    const id = await composing([message()]);
    await releaseLostEditions(services);
    expect((await stored(id)).status).toBe('composing');
    const updatedAt = new Date(Date.now() - 2 * 60 * 60 * 1_000);
    await database.edition.update({ where: { id }, data: { updatedAt } });
    await releaseLostEditions(services);
    expect((await stored(id)).status).toBe('failed');
  });
});

describe('the browser', () => {
  const page = { widthMm: 100, heightMm: 100, photo: async () => undefined };

  it('runs no scripts and reaches nothing outside', async () => {
    const html = (body: string) => `<section class="sheet">${body}</section>`;
    const script = html('<script>document.body.innerHTML = "<img src=/photos/1/0.jpg>"</script>');
    await expect(draw({ ...page, html: script }, env.PDF_BROWSER_PATH)).resolves.toBeDefined();
    const outside = html('<img src="http://127.0.0.1:9000/">');
    await expect(draw({ ...page, html: outside }, env.PDF_BROWSER_PATH)).rejects.toThrow();
    const escape = html('<link rel="stylesheet" href="/fonts/nunito-sans/../../../package.json">');
    await expect(draw({ ...page, html: escape }, env.PDF_BROWSER_PATH)).rejects.toThrow();
  });
});

it('keeps the photos of an edition when a message lets go of them', async () => {
  const [used, unused] = [await photo(), await photo()];
  await composing([message({ photos: [used] })]);
  await database.mediaAsset.updateMany({
    where: { id: { in: [used.mediaId, unused.mediaId] } },
    data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1_000) },
  });
  await cleanUpMedia(services);
  const find = (id: string) => database.mediaAsset.findUnique({ where: { id } });
  expect(await find(used.mediaId)).not.toBeNull();
  expect(await find(unused.mediaId)).toBeNull();
});
