import { keyAspectRatio, keyColors, keySvg } from '@fgos/design';
import { addressSheetSpec } from './address-sheet.js';
import { escape, families, fontLinks, picture, words } from './markup.js';
import type { PrintSpec } from './spec.js';

export interface KeepsakeSheet {
  /** Of whoever asked for the data. */
  name: string;
  madeAt: Date;
  messages: number;
  photos: number;
  gazettes: number;
  yearbooks: number;
}

/** Comes out of a printer at home, so nothing is cut off. */
export const keepsakeSheetSpec: PrintSpec = addressSheetSpec;

const INK = '#17355F';
const PAPER = '#FFFFFF';
const MARGIN = 14.8;
const TAG = { top: 132, side: MARGIN, corner: 24 };

/**
 * The sheet that goes with a copy of everything: a key with a large tag. In Dutch, as everything
 * around an account is.
 */
export function keepsakeSheetHtml(sheet: KeepsakeSheet): string {
  const { trimWidthMm: width, trimHeightMm: height } = keepsakeSheetSpec;
  const date = new Intl.DateTimeFormat('nl-BE', {
    dateStyle: 'long',
    timeZone: 'Europe/Brussels',
  }).format(sheet.madeAt);
  const counts = [
    [sheet.messages, sheet.messages === 1 ? 'bericht' : 'berichten'],
    [sheet.photos, sheet.photos === 1 ? 'foto' : 'foto’s'],
    [sheet.gazettes, sheet.gazettes === 1 ? 'krant' : 'kranten'],
    [sheet.yearbooks, sheet.yearbooks === 1 ? 'jaarboek' : 'jaarboeken'],
  ] as const;
  const inside = { x: TAG.side + 14, w: width - 2 * TAG.side - 28 };
  const column = inside.w / counts.length;
  const key = { h: 138, w: 138 * keyAspectRatio };
  const steps = [
    'Open <b>lees-mij.html</b> om alles te lezen, ook zonder internet.',
    'De foto’s staan in de map <b>fotos</b>, de kranten in <b>kranten</b>.',
    'In <b>gegevens.json</b> staat hetzelfde voor een computer, met nog wat meer.',
    'In de kranten staan ook woorden van anderen. Wees daar lief voor.',
  ];
  return `<!doctype html><html lang="nl-BE"><head><meta charset="utf-8">
<title>${escape(`Alles van ${sheet.name}`)}</title>${fontLinks}
<style>
@page{size:${width}mm ${height}mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0;font-synthesis:none}
body{color:${INK};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{position:relative;overflow:hidden;width:${width}mm;height:${height}mm;background:${keyColors.cabinet}}
.line,.shape,.tag,.steps{position:absolute}
.line{white-space:pre}
.light{color:${PAPER}}
b{${families.strong}}
.drawing svg{display:block;width:100%;height:100%}
.tag{left:${TAG.side}mm;right:${TAG.side}mm;top:${TAG.top}mm;bottom:${MARGIN}mm;background:${keyColors.tag};clip-path:polygon(24% 0,76% 0,100% ${TAG.corner}mm,100% 100%,0 100%,0 ${TAG.corner}mm)}
.hole{position:absolute;left:${width / 2 - 4.8}mm;top:${TAG.top + 6.4}mm;width:9.6mm;height:9.6mm;border-radius:50%;background:${keyColors.cabinet}}
.steps{left:${inside.x}mm;width:${inside.w}mm;top:${TAG.top + 78}mm;padding-left:7mm;font-size:15pt;line-height:1.4}
.steps li{padding:0 0 3mm 1mm}
${Object.entries(families)
  .map(([name, rule]) => `.${name}{${rule}}`)
  .join('')}
</style></head><body><section class="sheet" data-page="1">
${picture({ x: width - 20 - key.w, y: -1.6, ...key }, keySvg('clover'))}
<div class="light">
${words('p', 'Family Gazette', { x: MARGIN, y: 12.7, w: 90 }, 'display', 21)}
${words('h1', 'Alles van', { x: MARGIN, y: 34, w: 104 }, 'display', 62)}
${words('h1', sheet.name, { x: MARGIN, y: 59, w: 104 }, 'display', 62)}
</div>
<div class="tag"></div><div class="hole"></div>
${words('p', `Jouw gegevens bij Family Gazette, opgehaald op ${date}`, { ...inside, y: TAG.top + 29 }, 'strong', 15)}
${counts
  .map(([count, label], at) => {
    const place = { x: inside.x + at * column, w: column - 3 };
    return (
      words('p', String(count), { ...place, y: TAG.top + 42 }, 'display', 46) +
      words('p', label, { ...place, y: TAG.top + 60 }, 'strong', 14)
    );
  })
  .join('')}
<ol class="steps body">${steps.map((step) => `<li>${step}</li>`).join('')}</ol>
</section></body></html>`;
}
