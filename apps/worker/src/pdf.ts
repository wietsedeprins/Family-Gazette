import { type PrintSpec, pageSizeWithBleed } from '@fgos/publication';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';

const POINTS_PER_MM = 72 / 25.4;
/** A browser rounds to whole pixels of 1/96 inch. */
const TOLERANCE = 1;

/** Something is wrong with the pages themselves, so trying again gives the same. */
export class InvalidPages extends Error {
  override readonly name = 'InvalidPages';
}

export interface PdfExpectation {
  spec: PrintSpec;
  bleed: boolean;
  pageCount: number;
  title: string;
  language: string;
  /** Written in the file instead of the clock, so the same edition says the same. */
  date: Date;
}

/** Marks where the paper is cut, and refuses a file with another size or number of pages. */
export async function finishPdf(
  drawn: Uint8Array,
  { spec, bleed, pageCount, title, language, date }: PdfExpectation,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(drawn, { updateMetadata: false });
  const margin = bleed ? spec.bleedMm * POINTS_PER_MM : 0;
  const sheet = pageSizeWithBleed({ ...spec, bleedMm: bleed ? spec.bleedMm : 0 });
  const [width, height] = [sheet.widthMm * POINTS_PER_MM, sheet.heightMm * POINTS_PER_MM];
  const pages = pdf.getPages();
  if (pages.length !== pageCount) throw new InvalidPages('Wrong number of pages.');
  for (const page of pages) {
    const size = page.getSize();
    if (Math.abs(size.width - width) > TOLERANCE || Math.abs(size.height - height) > TOLERANCE) {
      throw new InvalidPages('Wrong page size.');
    }
    page.setMediaBox(0, size.height - height, width, height);
    page.setCropBox(0, size.height - height, width, height);
    page.setBleedBox(0, size.height - height, width, height);
    page.setTrimBox(margin, size.height - height + margin, width - 2 * margin, height - 2 * margin);
  }
  assertFontsEmbedded(pdf);
  pdf.setTitle(title, { showInWindowTitleBar: true });
  pdf.setLanguage(language);
  pdf.setCreator('Family Gazette');
  pdf.setProducer('Family Gazette');
  pdf.setCreationDate(date);
  pdf.setModificationDate(date);
  return pdf.save();
}

/** A printer that lacks a font would put another one in its place. */
function assertFontsEmbedded(pdf: PDFDocument): void {
  // The other kinds are a wrapper around one of these, or drawings inside the file (Type 3).
  const kinds = ['CIDFontType0', 'CIDFontType2', 'TrueType', 'Type1'].map((name) =>
    PDFName.of(name),
  );
  const files = ['FontFile', 'FontFile2', 'FontFile3'].map((name) => PDFName.of(name));
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    const kind = object.get(PDFName.of('Subtype'));
    if (!kinds.some((name) => name === kind)) continue;
    const descriptor = object.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
    if (!files.some((name) => descriptor?.has(name))) {
      throw new InvalidPages('A font is not in the file.');
    }
  }
}
