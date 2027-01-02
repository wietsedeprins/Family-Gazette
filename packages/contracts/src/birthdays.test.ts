import { expect, it } from 'vitest';
import { createBirthdayRequestSchema, updateBirthdayRequestSchema } from './index.js';

const accepts = (date: object) =>
  createBirthdayRequestSchema.safeParse({ name: 'Noor', ...date }).success;

it('takes only days that exist', () => {
  expect(accepts({ day: 29, month: 2 })).toBe(true);
  expect(accepts({ day: 29, month: 2, year: 2024 })).toBe(true);
  expect(accepts({ day: 29, month: 2, year: 2023 })).toBe(false);
  expect(accepts({ day: 31, month: 4 })).toBe(false);
});

it('does not know who still has to be born', () => {
  expect(accepts({ day: 1, month: 1, year: new Date().getFullYear() + 1 })).toBe(false);
});

it('leaves the year out unless it is given, and wants it back in a change', () => {
  const date = { name: ' Noor ', day: 11, month: 1 };
  expect(createBirthdayRequestSchema.parse(date)).toEqual({ ...date, name: 'Noor', year: null });
  const updatedAt = '2027-01-01T10:00:00.000Z';
  expect(updateBirthdayRequestSchema.safeParse({ ...date, updatedAt }).success).toBe(false);
});
