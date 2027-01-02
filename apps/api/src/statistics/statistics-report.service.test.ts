import { describe, expect, it } from 'vitest';
import { periodBefore, periodOf, weeksOf } from './statistics-report.service.js';

describe('periods', () => {
  it('end today, or are a whole month', () => {
    expect(periodOf({}, '2027-01-28')).toEqual({ from: '2027-01-01', to: '2027-01-28' });
    expect(periodOf({ month: '2027-02' }, '2027-01-28')).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
    expect(periodBefore({ from: '2027-01-01', to: '2027-01-28' })).toEqual({
      from: '2026-12-04',
      to: '2026-12-31',
    });
  });

  it.each([4, 12, 52] as const)('of %i weeks have as many weeks', (weeks) => {
    const period = periodOf({ weeks }, '2027-01-28');
    const starts = weeksOf(period);
    expect(starts).toHaveLength(weeks);
    expect(starts[0]).toBe(period.from);
    expect(starts.at(-1)).toBe('2027-01-22');
  });
});
