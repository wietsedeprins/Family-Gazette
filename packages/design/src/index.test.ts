import { expect, it } from 'vitest';
import {
  airmailSvg,
  colors,
  houseIndex,
  houseSvgs,
  plotSvg,
  postmarkSvg,
  stampSvg,
  streetSvg,
  textPairs,
} from './index.js';

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

it.each(textPairs)('%s on %s is readable (WCAG AA)', (foreground, background) => {
  const [dark = 0, light = 0] = [luminance(colors[foreground]), luminance(colors[background])].sort(
    (a, b) => a - b,
  );
  expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(4.5);
});

it.each([
  ['street', streetSvg],
  ['stamp', stampSvg],
  ['postmark', postmarkSvg],
  ['airmail edging', airmailSvg],
  ['houses', houseSvgs.join('')],
  ['empty plot', plotSvg],
])('keeps the %s printable: no gradients, filters or embedded images', (_name, drawing) => {
  expect(drawing).not.toMatch(/Gradient|filter|<image|data:/);
});

it('has 18 different houses and keeps giving someone the same one', () => {
  expect(new Set(houseSvgs).size).toBe(18);
  const id = '4c5c8218-e6d1-4107-b303-b59fdc0ba050';
  expect(houseIndex(id)).toBe(houseIndex(id));
  const ids = Array.from({ length: 200 }, () => crypto.randomUUID());
  expect(new Set(ids.map(houseIndex)).size).toBeGreaterThan(12);
});
