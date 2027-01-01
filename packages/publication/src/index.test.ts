import { expect, it } from 'vitest';
import { defaultPrintSpecs, pageSizeWithBleed } from './index.js';

it('adds bleed on every side', () => {
  expect(pageSizeWithBleed(defaultPrintSpecs.gazette)).toEqual({ widthMm: 216, heightMm: 303 });
});
