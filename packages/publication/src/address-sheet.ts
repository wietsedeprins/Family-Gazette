import { departureSvg } from '@fgos/design';
import { labelsFor, periodLabel } from './labels.js';
import { escape, families, fontLinks, picture, shape, words } from './markup.js';
import type { PrintSpec } from './spec.js';

export interface AddressSheet {
  orderNumber: number;
  copies: number;
  pageCount: number;
  periodStart: string;
  periodEnd: string;
  /** Of whoever gets it. */
  locale: string;
  /** What the family calls them. */
  recipientName: string;
  familyName: string;
  address: {
    name: string;
    line1: string;
    line2: string;
    postalCode: string;
    city: string;
    region: string;
    countryCode: string;
  };
}

/** Comes out of an office printer, so nothing is cut off. */
export const addressSheetSpec: PrintSpec = {
  trimWidthMm: 210,
  trimHeightMm: 297,
  bleedMm: 0,
  safeAreaMm: 10,
  pageMultiple: 1,
};
/** Post inside this country goes without its name. */
const HOME = 'BE';
const INK = '#17355F';
const MARGIN = 12.7;
const TICKET = { x: MARGIN, y: 89, w: 184.6, h: 79.4 };
const STUB = 58;

/** The train ticket that travels on top of a parcel: for whom it is, and from whom. */
export function addressSheetHtml(sheet: AddressSheet): string {
  const { orderNumber, copies, pageCount, locale, recipientName, familyName, address } = sheet;
  const labels = labelsFor(locale);
  const { ticket } = labels;
  const { trimWidthMm: width, trimHeightMm: height } = addressSheetSpec;
  const wide = { x: MARGIN, w: width - 2 * MARGIN };
  const country =
    address.countryCode === HOME
      ? ''
      : (new Intl.DisplayNames(locale, { type: 'region' }).of(address.countryCode) ?? '');
  const lines = [
    address.line1,
    address.line2,
    `${address.postalCode} ${address.city}`,
    address.region,
    country.toLocaleUpperCase(locale),
  ].filter((line) => line.trim() !== '');
  const to = { x: TICKET.x + 10, w: TICKET.w - STUB - 18 };
  const stub = { x: TICKET.x + TICKET.w - STUB + 6, w: STUB - 11 };
  const notes = [
    labels.from(familyName),
    ticket.pages(pageCount),
    ticket.copies(copies),
    ticket.class,
  ];
  return `<!doctype html><html lang="${escape(locale)}"><head><meta charset="utf-8">
<title>${escape(ticket.order(orderNumber))}</title>${fontLinks}
<style>
@page{size:${width}mm ${height}mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0;font-synthesis:none}
body{color:${INK};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{position:relative;overflow:hidden;width:${width}mm;height:${height}mm;background:#F7B38D}
.line,.shape{position:absolute}
.line{white-space:pre}
b{${families.strong}}
.drawing svg{display:block;width:100%;height:100%}
.tear{position:absolute;border-left:1.5mm dotted ${INK}}
${Object.entries(families)
  .map(([name, rule]) => `.${name}{${rule}}`)
  .join('')}
</style></head><body><section class="sheet" data-page="1">
${words('p', 'Family Gazette', { ...wide, y: 11.6 }, 'display', 19)}
${words('p', ticket.order(orderNumber), { ...wide, y: 12.6 }, 'strong', 14, 'right')}
${words('h1', ticket.oneWay, { ...wide, y: 30 }, 'display', 63)}
${words('h1', ticket.to(recipientName), { ...wide, y: 52.5 }, 'display', 63)}
${shape(TICKET, '#FFFFFF')}
${shape({ ...TICKET, x: TICKET.x + TICKET.w - STUB, w: STUB }, '#FFD36B')}
<div class="tear" style="left:${TICKET.x + TICKET.w - STUB}mm;top:${TICKET.y}mm;height:${TICKET.h}mm"></div>
${words('p', address.name, { ...to, y: TICKET.y + 10 }, 'display', 34)}
${lines.map((line, at) => words('p', line, { ...to, y: TICKET.y + 25 + at * 9.2 }, 'body', 22)).join('')}
${words('p', periodLabel(sheet.periodStart, sheet.periodEnd, locale), { ...stub, y: TICKET.y + 10 }, 'display', 22)}
${notes.map((note, at) => words('p', note, { ...stub, y: TICKET.y + 25 + at * 8 }, 'strong', 14)).join('')}
${picture({ x: 0, y: height - 105.8, w: width, h: 105.8 }, departureSvg())}
</section></body></html>`;
}
