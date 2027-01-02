import { describe, expect, it } from 'vitest';
import {
  arrangementText,
  checkEdition,
  describeEdition,
  describePeriod,
  editionName,
  firstToOpen,
  isPublished,
  isWaiting,
  mayApprove,
  periodChoices,
  suggestPeriod,
  wholePhotosText,
} from './edition-forms.js';
import { type EditionIssue, editionSchema } from './editions.js';

const days = (periodStart: string, periodEnd: string) => ({ periodStart, periodEnd });
const issue = (change: Partial<EditionIssue> = {}): EditionIssue => ({
  code: 'photo_low_resolution',
  severity: 'warning',
  page: 2,
  messageId: 'm',
  mediaId: 'f',
  dpi: 90,
  ...change,
});
const proof = { issues: [], outdated: false, newMessageCount: 0, pageCount: 4, locale: 'nl-BE' };

it.each([
  ['2027-01-01', '2027-01-31', 'Januari 2027'],
  ['2028-02-01', '2028-02-29', 'Februari 2028'],
  ['2026-01-01', '2026-12-31', '2026'],
  ['2027-01-05', '2027-02-04', '5 januari tot 4 februari 2027'],
  ['2026-12-20', '2027-01-05', '20 december 2026 tot 5 januari 2027'],
])('calls %s to %s "%s"', (start, end, name) => {
  expect(describePeriod(days(start, end))).toBe(name);
});

it('says that a yearbook is one', () => {
  const year = days('2026-01-01', '2026-12-31');
  expect(editionName({ ...year, publicationType: 'yearbook' })).toBe('Jaarboek 2026');
  expect(editionName({ ...year, publicationType: 'gazette' })).toBe('2026');
});

it('waits only for the machine, and shows the family only what is finished', () => {
  const statuses = editionSchema.shape.status.options;
  expect(statuses.filter((status) => isWaiting({ status }))).toEqual(['composing', 'approved']);
  expect(statuses.filter((status) => isPublished({ status }))).toEqual([
    'rendered',
    'queued_for_print',
    'printing',
    'shipped',
    'delivered',
  ]);
  for (const status of statuses) expect(describeEdition({ status }).label).not.toBe('');
});

it('opens what waits for a person first', () => {
  const [done, review] = [{ status: 'rendered' } as const, { status: 'review' } as const];
  expect(firstToOpen([done, review])).toBe(review);
  expect(firstToOpen([done])).toBe(done);
  expect(firstToOpen([])).toBeUndefined();
});

describe('the check before a yes', () => {
  it('says what is in order', () => {
    expect(checkEdition(proof)).toEqual([
      { good: true, text: '4 bladzijden, alles blijft binnen de snijrand.', messageId: null },
      { good: true, text: 'Elk bericht staat in het Nederlands.', messageId: null },
    ]);
  });

  it('points to the message, says things once and counts what is too much', () => {
    const many = Array.from({ length: 9 }, (_, page) => issue({ page }));
    const checks = checkEdition({ ...proof, issues: [...many, issue({ page: 0 })] });
    expect(checks.filter(({ good }) => !good)).toHaveLength(7);
    expect(checks.at(-1)?.text).toBe('En nog 3 andere.');
    expect(checks.find(({ good }) => !good)).toMatchObject({ messageId: 'm' });
  });

  it('drops a good word that is no longer true', () => {
    const issues = [issue({ code: 'not_translated' }), issue({ code: 'text_overflow' })];
    expect(checkEdition({ ...proof, issues }).some(({ good }) => good)).toBe(false);
  });

  it('asks to compose again after a change', () => {
    const texts = checkEdition({ ...proof, outdated: true, newMessageCount: 2 });
    expect(texts.slice(0, 2).every(({ good }) => !good)).toBe(true);
    expect(texts[1]?.text).toContain('2 berichten');
  });

  it('allows a yes with a warning, and not with an error or old pages', () => {
    const open = { canApprove: true, outdated: false, issues: [issue()] };
    expect(mayApprove(open)).toBe(true);
    expect(mayApprove({ ...open, outdated: true })).toBe(false);
    expect(mayApprove({ ...open, issues: [issue({ severity: 'error' })] })).toBe(false);
    expect(mayApprove({ ...open, canApprove: false })).toBe(false);
  });
});

it.each([
  ['gazette', '2027-01-02', '2026-12-01', '2026-12-31'],
  ['gazette', '2027-01-25', '2027-01-01', '2027-01-31'],
  ['yearbook', '2027-01-02', '2026-01-01', '2026-12-31'],
  ['yearbook', '2026-11-20', '2026-01-01', '2026-12-31'],
] as const)('proposes for a %s on %s the days from %s to %s', (type, today, start, end) => {
  const now = new Date(`${today}T12:00:00Z`);
  expect(suggestPeriod(type, '2025-03-01T12:00:00Z', now)).toEqual(days(start, end));
});

it('proposes no days from before the family was there', () => {
  const now = new Date('2027-01-02T12:00:00Z');
  const began = '2027-01-01T12:00:00Z';
  expect(suggestPeriod('gazette', began, now)).toEqual(days('2027-01-01', '2027-01-31'));
  expect(suggestPeriod('yearbook', began, now)).toEqual(days('2027-01-01', '2027-12-31'));
});

it('lets people pick a month or a year, with the proposed one among them', () => {
  const now = new Date('2027-01-02T12:00:00Z');
  const months = periodChoices('gazette', '2026-11-20T12:00:00Z', now);
  expect(months.map(describePeriod)).toEqual(['Januari 2027', 'December 2026', 'November 2026']);
  expect(months).toContainEqual(suggestPeriod('gazette', '2026-11-20T12:00:00Z', now));
  const years = periodChoices('yearbook', '2020-01-01T12:00:00Z', now);
  expect(years.map(describePeriod)).toEqual(['2027', '2026', '2025']);
  expect(periodChoices('yearbook', '2027-01-01T12:00:00Z', now)).toHaveLength(1);
});

it('says that every photo is whole, and nothing when there is none', () => {
  expect([0, 1, 2, 4, 14].map(wholePhotosText)).toEqual([
    undefined,
    'De foto staat er volledig op.',
    'Beide foto’s staan er volledig op.',
    'Alle vier de foto’s staan er volledig op.',
    'Alle 14 de foto’s staan er volledig op.',
  ]);
});

it('says who chose how a page hangs, and when there is no choice', () => {
  const sketch = { ground: '#FFFFFF', shapes: [], photos: [], texts: [] };
  const wall = { arrangement: 'wall', sketch } as const;
  const large = { arrangement: 'large', sketch } as const;
  const options = [wall, large];
  const say = arrangementText;
  expect(say({ arrangement: 'wall', automatic: 'wall', options })).toContain('koos zelf');
  expect(say({ arrangement: 'large', automatic: 'wall', options })).toContain('iemand van jullie');
  expect(say({ arrangement: 'wall', automatic: 'wall', options: [wall] })).toContain('alleen zo');
});
