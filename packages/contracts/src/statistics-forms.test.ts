import { expect, it } from 'vitest';
import {
  describeAnswers,
  describePages,
  describeSources,
  monthBefore,
  pageOfPath,
  reportMonth,
  sourceOf,
  statisticPageSchema,
  visitEventsRequestSchema,
  weekBars,
} from './index.js';

it('keeps the address of a page in the browser, and only tells what kind it is', () => {
  const id = '4c5c8218-e6d1-4107-b303-b59fdc0ba050';
  expect(
    [
      '/',
      '/account-maken',
      '/wachtwoord/nieuw',
      `/uitnodiging/${id}`,
      '/families',
      '/families/nieuw',
      `/families/${id}`,
      `/families/${id}/leden/${id}`,
      `/families/${id}/berichten/${id}`,
      `/families/${id}/verjaardagen`,
      `/een-geheim/${id}`,
    ].map(pageOfPath),
  ).toEqual([
    'start',
    'sign-up',
    'password',
    'invitation',
    'families',
    'families',
    'family',
    'family',
    'messages',
    'birthdays',
    'other',
  ]);
  for (const own of ['/beheer', '/beheer/cijfers', '/drukkerij']) {
    expect(pageOfPath(own)).toBeUndefined();
  }
});

it('knows how somebody came in without telling from which page', () => {
  const from = (referrer: string, path = '/') => sourceOf(path, referrer, 'krant.be');
  expect(from('')).toBe('direct');
  expect(from('https://www.google.be/search?q=krant')).toBe('search');
  expect(from('https://l.facebook.com/')).toBe('social');
  expect(from('https://t.co/x')).toBe('social');
  expect(from('https://bakkerij.be/blog')).toBe('other');
  expect(from('https://krant.be/families')).toBeUndefined();
  expect(from('https://mail.google.com', '/uitnodiging/geheim')).toBe('invitation');
});

it('has a name for every page', () => {
  const pages = statisticPageSchema.options.map((page, at) => ({
    page,
    views: at,
    loadMs: at === 1 ? 2_600 : null,
    errors: at === 1 ? 3 : 0,
  }));
  const rows = describePages({ pages });
  expect(rows).toHaveLength(pages.length);
  expect(new Set(rows.map(({ name }) => name)).size).toBe(pages.length);
  expect(rows.at(-2)).toMatchObject({ speed: '2,6 s', slow: true, errors: '3', broken: true });
});

it('draws bars against the largest one', () => {
  const weeks = [
    { from: '2026-12-21', visitors: 50 },
    { from: '2026-12-28', visitors: 200 },
  ];
  expect(weekBars({ weeks })).toEqual([
    { label: 'Week van 21 december', value: 50, share: 0.25 },
    { label: 'Week van 28 december', value: 200, share: 1 },
  ]);
  const sources = { invitation: 0, search: 2, social: 0, other: 0, direct: 1 };
  expect(describeSources({ sources })[0]).toMatchObject({ value: 2, share: 1 });
  expect(weekBars({ weeks: [{ from: '2026-12-21', visitors: 0 }] })[0]?.share).toBe(0);
});

it('says how much is left out, and names the months', () => {
  expect(describeAnswers({ consent: { yes: 3, no: 1 } })).toContain('75% ja');
  expect(describeAnswers({ consent: { yes: 0, no: 0 } })).toContain('Nog niemand');
  expect(reportMonth('2026-12')).toBe('December 2026');
  expect(monthBefore('2027-01')).toBe('2026-12');
  expect(monthBefore('2027-01', 13)).toBe('2025-12');
});

it('takes no address instead of a kind of page', () => {
  const visitorId = '4c5c8218-e6d1-4107-b303-b59fdc0ba050';
  const events = [{ kind: 'page', page: '/families/geheim' }];
  expect(visitEventsRequestSchema.safeParse({ visitorId, events }).success).toBe(false);
});
