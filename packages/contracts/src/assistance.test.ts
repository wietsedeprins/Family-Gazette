import { expect, it } from 'vitest';
import { requestLayoutSchema, requestTranslationsSchema } from './index.js';

it('only translates into languages that exist here, once each', () => {
  expect(requestTranslationsSchema.parse({ targetLocales: ['fr-BE'] })).toEqual({
    targetLocales: ['fr-BE'],
    again: false,
  });
  for (const targetLocales of [[], ['fr'], ['xx-XX'], ['fr-BE', 'fr-BE'], 'fr-BE', undefined]) {
    expect(requestTranslationsSchema.safeParse({ targetLocales }).success).toBe(false);
  }
});

it('takes a period of at most a year, in the right order', () => {
  const recipientId = '7d0f7a52-54c5-4b6a-8c0d-3c8f7d4f5b11';
  const valid = (periodStart: string, periodEnd: string) =>
    requestLayoutSchema.safeParse({ recipientId, periodStart, periodEnd }).success;
  expect(valid('2027-01-01', '2027-01-31')).toBe(true);
  expect(valid('2027-01-31', '2027-01-31')).toBe(true);
  expect(valid('2027-01-31', '2027-01-01')).toBe(false);
  expect(valid('2026-01-01', '2027-12-31')).toBe(false);
  expect(valid('2027-02-30', '2027-03-01')).toBe(false);
});
