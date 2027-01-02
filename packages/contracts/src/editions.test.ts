import { expect, it } from 'vitest';
import { createEditionRequestSchema } from './index.js';

const edition = {
  recipientId: crypto.randomUUID(),
  publicationType: 'gazette',
  periodStart: '2027-01-01',
  periodEnd: '2027-01-31',
};
const isValid = (change: object) =>
  createEditionRequestSchema.safeParse({ ...edition, ...change }).success;

it('takes a period of one day up to a year', () => {
  expect(isValid({})).toBe(true);
  expect(isValid({ periodEnd: '2027-01-01' })).toBe(true);
  expect(isValid({ periodEnd: '2027-12-31' })).toBe(true);
  expect(isValid({ periodEnd: '2026-12-31' })).toBe(false);
  expect(isValid({ periodEnd: '2028-02-01' })).toBe(false);
});

it('refuses unknown kinds, languages and titles that do not fit', () => {
  expect(isValid({ publicationType: 'poster' })).toBe(false);
  expect(isValid({ locale: 'xx-XX' })).toBe(false);
  expect(isValid({ title: 'x'.repeat(61) })).toBe(false);
  expect(isValid({ title: '  ' })).toBe(false);
});
