import { expect, it } from 'vitest';
import { composeLayout } from './compose.js';
import { content, idOf, message, photo } from './fixtures.js';
import { dpiOf, inspectLayout } from './inspect.js';
import { pageSizeWithBleed, printSpecFor } from './spec.js';
import { templateFor } from './template.js';

const spec = printSpecFor('mock', 'gazette');

it('adds bleed on every side', () => {
  expect(pageSizeWithBleed(spec)).toEqual({ widthMm: 216, heightMm: 303 });
});

it('counts the pixels that are left after cutting', () => {
  expect(dpiOf({ width: 3_000, height: 3_000 }, { w: 254, h: 127 })).toBe(300);
});

it('flags a photo that is too small for its place', () => {
  const input = content({
    messages: [message(1, { photos: [photo(10, 640, 480)] }), message(2, { photos: [photo(11)] })],
  });
  expect(inspectLayout(composeLayout(input, spec), input)).toMatchObject([
    { code: 'photo_low_resolution', severity: 'warning', page: 1, mediaId: idOf(10) },
  ]);
});

it('flags words without an approved translation and letters that cannot be printed', () => {
  const input = content({
    locale: 'fr-BE',
    messages: [
      message(1, { text: 'Dag oma 🎂' }),
      message(2, { text: '你好', textLocale: 'fr-BE' }),
    ],
  });
  expect(inspectLayout(composeLayout(input, spec), input)).toMatchObject([
    { code: 'not_translated', messageId: idOf(1) },
    { code: 'unsupported_characters', messageId: idOf(2) },
  ]);
});

it('refuses words outside the safe area', () => {
  const input = content();
  const template = { ...templateFor('gazette'), margin: 2, padding: 1 };
  const codes = inspectLayout(composeLayout(input, spec, template), input).map(({ code }) => code);
  expect(codes).toContain('text_outside_safe_area');
});

it('keeps old template versions apart and refuses unknown ones', () => {
  expect(templateFor('yearbook').publicationType).toBe('yearbook');
  expect(() => templateFor('gazette', 'basis', 99)).toThrow();
});
