import { expect, it } from 'vitest';
import { colors, streetSvg, textPairs } from './index.js';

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

it('keeps the street printable: no gradients, filters or embedded images', () => {
  expect(streetSvg).not.toMatch(/Gradient|filter|<image|data:/);
});
