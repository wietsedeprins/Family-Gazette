import { createHash, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@fgos/database';
import {
  documentKey,
  type DocumentType,
  type EditionFailure,
  pageImageKey,
  type PrintProviderCode,
  variantKey,
} from '@fgos/domain';
import type { ObjectStorage } from '@fgos/integrations';
import {
  composeLayout,
  type ContentSnapshot,
  contentSnapshotSchema,
  type DocumentReport,
  documentReportSchema,
  editionHtml,
  inspectLayout,
  type Issue,
  type LayoutSnapshot,
  layoutSnapshotSchema,
  pageSizeWithBleed,
  photoPath,
  photosOn,
  type PlacedPhoto,
  printSpecFor,
} from '@fgos/publication';
import sharp from 'sharp';
import { draw } from './browser.js';
import { finishPdf, InvalidPages } from './pdf.js';

export interface PublicationServices {
  database: PrismaClient;
  storage: ObjectStorage;
  printProvider: PrintProviderCode;
  /** The browser of the system, where Playwright has none of its own. */
  browserPath?: string | undefined;
}

const MM_PER_INCH = 25.4;
/** Pixels per inch that a photo keeps. More only makes the file larger. */
const sharpness = { screen: 150, print: 300 } as const;
const PDF = 'application/pdf';

/** Cuts the photo to its place here, if the design does, so the file holds no pixels that nobody sees. */
async function cut(photo: Uint8Array, frame: PlacedPhoto, dpi: number): Promise<Uint8Array> {
  const image = sharp(photo);
  const { width = 1, height = 1 } = await image.metadata();
  const size = {
    width: Math.max(1, Math.round((frame.w / MM_PER_INCH) * dpi)),
    withoutEnlargement: true,
  };
  const ratio = frame.w / frame.h;
  // A photo that is shown whole keeps its last row of pixels, which rounding would cut off.
  const isWhole = frame.frame !== undefined;
  const across = isWhole ? width : Math.max(1, Math.min(width, Math.round(height * ratio)));
  const down = isWhole ? height : Math.max(1, Math.min(height, Math.round(width / ratio)));
  const start = (size: number, part: number, focus: number) =>
    Math.round(Math.min(size - part, Math.max(0, size * focus - part / 2)));
  return image
    .extract({
      left: start(width, across, frame.focusX),
      top: start(height, down, frame.focusY),
      width: across,
      height: down,
    })
    .resize(size)
    .toColourspace('srgb')
    .jpeg({ quality: dpi >= 300 ? 95 : 86, chromaSubsampling: dpi >= 300 ? '4:4:4' : '4:2:0' })
    .toBuffer();
}

interface Pages {
  layout: LayoutSnapshot;
  content: ContentSnapshot;
  date: Date;
}

async function makePdf(
  { storage, browserPath }: PublicationServices,
  { layout, content, date }: Pages,
  target: 'screen' | 'print',
  missing: ReadonlySet<string>,
  onPicture?: (page: number, png: Uint8Array) => Promise<void>,
) {
  const bleed = target === 'print';
  const frames = new Map(
    layout.pages.flatMap((page) =>
      photosOn(page).map((frame, index) => [photoPath(page.number, index), frame] as const),
    ),
  );
  const sheet = pageSizeWithBleed({ ...layout.spec, bleedMm: bleed ? layout.spec.bleedMm : 0 });
  const { pdf, overflow } = await draw(
    {
      html: editionHtml(layout, content, { bleed, missing }),
      ...sheet,
      photo: async (path) => {
        const frame = frames.get(path);
        if (!frame) return undefined;
        const photo = await storage.read(variantKey(frame.mediaId, 'print'));
        return cut(photo, frame, sharpness[target]);
      },
      ...(onPicture && { onPicture }),
    },
    browserPath,
  );
  const file = await finishPdf(pdf, {
    spec: layout.spec,
    bleed,
    pageCount: layout.pages.length,
    title: layout.words.title,
    language: layout.locale,
    date,
  });
  return { file, overflow };
}

/** Photos that the storage no longer has. */
async function findMissing(
  storage: ObjectStorage,
  { messages }: ContentSnapshot,
): Promise<Set<string>> {
  const ids = messages.flatMap(({ photos }) => photos.map(({ mediaId }) => mediaId));
  const missing = new Set<string>();
  for (let at = 0; at < ids.length; at += 20) {
    await Promise.all(
      ids.slice(at, at + 20).map(async (id) => {
        if ((await storage.size(variantKey(id, 'print'))) === undefined) missing.add(id);
      }),
    );
  }
  return missing;
}

function reportOf(
  { template, spec, pages }: LayoutSnapshot,
  bleed: boolean,
  issues: Issue[],
): DocumentReport {
  const bleedMm = bleed ? spec.bleedMm : 0;
  const { widthMm, heightMm } = pageSizeWithBleed({ ...spec, bleedMm });
  return {
    schema: 1,
    template: `${template.name}@${template.version}`,
    issues,
    checks: {
      pageCount: pages.length,
      pageWidthMm: widthMm,
      pageHeightMm: heightMm,
      bleedMm,
      fontsEmbedded: true,
      colorSpace: 'sRGB',
      pdfStandard: null,
    },
  };
}

const documentRow = (
  editionId: string,
  documentType: DocumentType,
  storageKey: string,
  file: Uint8Array,
  validationReport: DocumentReport,
) => ({
  editionId,
  documentType,
  storageKey,
  checksumSha256: createHash('sha256').update(file).digest('hex'),
  pageCount: validationReport.checks.pageCount,
  fileSizeBytes: file.length,
  validationReport,
});

/**
 * Lays out the frozen content and makes the pages to look at. Safe to repeat: every attempt writes
 * files of its own, and only the first one that finishes counts.
 */
export async function composeEdition(
  services: PublicationServices,
  editionId: string,
): Promise<void> {
  const { database, storage, printProvider } = services;
  const edition = await database.edition.findUnique({ where: { id: editionId } });
  if (edition?.status !== 'composing') return;
  const content = contentSnapshotSchema.parse(edition.contentSnapshot);
  const spec = printSpecFor(printProvider, content.publicationType);
  const layout = composeLayout(content, spec);

  const missing = await findMissing(storage, content);
  const issues = inspectLayout(layout, content);
  for (const page of layout.pages) {
    for (const { mediaId } of photosOn(page).filter((photo) => missing.has(photo.mediaId))) {
      const messageId = content.messages.find(({ photos }) =>
        photos.some((photo) => photo.mediaId === mediaId),
      )?.id;
      issues.push({
        code: 'photo_missing',
        severity: 'error',
        page: page.number,
        messageId: messageId ?? null,
        mediaId,
        dpi: null,
      });
    }
  }

  const key = documentKey(editionId, 'preview', randomUUID());
  const date = edition.composedAt ?? edition.createdAt;
  const written = [key];
  let won = false;
  try {
    const { file, overflow } = await makePdf(
      services,
      { layout, content, date },
      'screen',
      missing,
      async (page, png) => {
        const picture = await sharp(png).webp({ quality: 82 }).toBuffer();
        written.push(pageImageKey(key, page));
        await storage.write(pageImageKey(key, page), picture, 'image/webp');
      },
    );
    for (const { page, messageId } of overflow) {
      issues.push({
        code: 'text_overflow',
        severity: 'error',
        page,
        messageId,
        mediaId: null,
        dpi: null,
      });
    }
    issues.sort((a, b) => a.page - b.page);
    await storage.write(key, file, PDF);
    won = await database.$transaction(async (tx) => {
      const { count } = await tx.edition.updateMany({
        where: { id: editionId, status: 'composing' },
        data: { status: 'review', layoutSnapshot: layout, updatedAt: new Date() },
      });
      if (count === 0) return false;
      await tx.generatedDocument.create({
        data: documentRow(editionId, 'preview', key, file, reportOf(layout, false, issues)),
      });
      return true;
    });
  } finally {
    // Nothing points to the files of an attempt that came to nothing.
    if (!won) await storage.remove(written);
  }
}

/**
 * Makes the files of an approved edition. The digital one is the preview that was approved, byte
 * for byte; the one for print shows the same pages, sharper and with room to cut.
 */
export async function renderEdition(
  services: PublicationServices,
  editionId: string,
): Promise<void> {
  const { database, storage } = services;
  const edition = await database.edition.findUnique({
    where: { id: editionId },
    include: { generatedDocuments: true },
  });
  if (edition?.status !== 'approved') return;
  const made = new Map(edition.generatedDocuments.map((file) => [file.documentType, file]));
  const preview = made.get('preview');
  if (!preview) throw new InvalidPages('There is no preview.');
  const content = contentSnapshotSchema.parse(edition.contentSnapshot);
  const layout = layoutSnapshotSchema.parse(edition.layoutSnapshot);
  const { issues } = documentReportSchema.parse(preview.validationReport);

  const keep = async (type: DocumentType, file: Uint8Array, report: DocumentReport) => {
    const key = documentKey(editionId, type, randomUUID());
    await storage.write(key, file, PDF);
    const { count } = await database.generatedDocument.createMany({
      data: [documentRow(editionId, type, key, file, report)],
      skipDuplicates: true,
    });
    if (count === 0) await storage.remove([key]);
  };

  if (!made.has('digital_pdf')) {
    const file = await storage.read(preview.storageKey);
    if (createHash('sha256').update(file).digest('hex') !== preview.checksumSha256) {
      throw new InvalidPages('The preview is not what was approved.');
    }
    await keep('digital_pdf', file, reportOf(layout, false, issues));
  }
  if (!made.has('print_pdf')) {
    if ((await findMissing(storage, content)).size > 0) throw new InvalidPages('A photo is gone.');
    const date = edition.approvedAt ?? edition.createdAt;
    const { file, overflow } = await makePdf(
      services,
      { layout, content, date },
      'print',
      new Set(),
    );
    if (overflow.length > 0) throw new InvalidPages('Words do not fit.');
    await keep('print_pdf', file, reportOf(layout, true, issues));
  }
  await database.edition.updateMany({
    where: { id: editionId, status: 'approved' },
    data: { status: 'rendered', updatedAt: new Date() },
  });
}

export async function failEdition(
  { database }: PublicationServices,
  editionId: string,
  failure: EditionFailure,
): Promise<void> {
  await database.edition.updateMany({
    where: { id: editionId, status: { in: ['composing', 'approved'] } },
    data: { status: 'failed', failure, updatedAt: new Date() },
  });
}

const HOUR = 60 * 60 * 1_000;

/** Lets go of work that got lost between the database and the queue, so it can be asked again. */
export async function releaseLostEditions(
  { database }: PublicationServices,
  now = new Date(),
): Promise<void> {
  await database.edition.updateMany({
    where: {
      status: { in: ['composing', 'approved'] },
      updatedAt: { lt: new Date(now.getTime() - HOUR) },
    },
    data: { status: 'failed', failure: 'unavailable', updatedAt: now },
  });
}
