import { describe, expect, it } from 'vitest';
import {
  addDays,
  celebrationsBetween,
  closingOf,
  isBirthDate,
  nextCelebration,
  todayIn,
} from './index.js';

it('knows which day it is where the family lives', () => {
  const now = new Date('2026-12-31T23:30:00Z');
  expect(todayIn('Europe/Brussels', now)).toBe('2027-01-01');
  expect(todayIn('America/New_York', now)).toBe('2026-12-31');
});

it('adds days over the end of a month, also when the clock changes', () => {
  expect(addDays('2027-02-27', 2)).toBe('2027-03-01');
  expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
});

it.each([
  [{ day: 29, month: 2, year: null }, true],
  [{ day: 29, month: 2, year: 2023 }, false],
  [{ day: 29, month: 2, year: 2024 }, true],
  [{ day: 31, month: 4, year: null }, false],
  [{ day: 1, month: 13, year: null }, false],
  [{ day: 0, month: 1, year: null }, false],
])('%j is a date: %s', (born, valid) => {
  expect(isBirthDate(born)).toBe(valid);
});

describe('birthdays', () => {
  const noor = { day: 11, month: 1, year: 2021 };

  it('counts today, and goes to next year after it', () => {
    expect(nextCelebration(noor, '2027-01-11')).toEqual({ date: '2027-01-11', age: 6 });
    expect(nextCelebration(noor, '2027-01-12')).toEqual({ date: '2028-01-11', age: 7 });
  });

  it('says no age without a year, and no zero for a baby', () => {
    expect(nextCelebration({ ...noor, year: null }, '2027-01-02').age).toBeNull();
    const baby = { day: 10, month: 6, year: 2027 };
    expect(nextCelebration(baby, '2027-06-10')).toEqual({ date: '2028-06-10', age: 1 });
    expect(celebrationsBetween(baby, '2027-06-01', '2027-06-30')).toEqual([]);
  });

  it('celebrates 29 February on the 28th in other years', () => {
    const leap = { day: 29, month: 2, year: 2024 };
    expect(nextCelebration(leap, '2027-01-01').date).toBe('2027-02-28');
    expect(nextCelebration(leap, '2028-01-01').date).toBe('2028-02-29');
  });

  it('finds them over the end of a year, with the first and the last day', () => {
    const found = celebrationsBetween(noor, '2026-12-01', '2027-01-11');
    expect(found).toEqual([{ date: '2027-01-11', age: 6 }]);
    expect(celebrationsBetween(noor, '2027-01-12', '2027-12-31')).toEqual([]);
    expect(celebrationsBetween(noor, '2026-01-01', '2027-12-31')).toHaveLength(2);
  });
});

it.each([
  [31, '2027-01-28', { opensOn: '2027-01-01', closesOn: '2027-01-31', daysLeft: 3 }],
  [31, '2027-01-31', { opensOn: '2027-01-01', closesOn: '2027-01-31', daysLeft: 0 }],
  [31, '2027-02-01', { opensOn: '2027-02-01', closesOn: '2027-02-28', daysLeft: 27 }],
  [30, '2027-03-01', { opensOn: '2027-03-01', closesOn: '2027-03-30', daysLeft: 29 }],
  [20, '2026-12-21', { opensOn: '2026-12-21', closesOn: '2027-01-20', daysLeft: 30 }],
])('closing on day %i, seen on %s', (closingDay, today, expected) => {
  expect(closingOf(closingDay, today)).toEqual(expected);
});
