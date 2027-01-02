import { expect, it } from 'vitest';
import { statisticsQuerySchema, visitEventsRequestSchema } from './index.js';

const visitorId = '3f0c9a52-6f0e-4c56-9a51-0a4f6d1f4a10';
const accepts = (event: object) =>
  visitEventsRequestSchema.safeParse({ visitorId, events: [event] }).success;

it('takes a kind of page and never its address', () => {
  expect(accepts({ kind: 'page', page: 'start', source: 'search', loadMs: 900 })).toBe(true);
  expect(accepts({ kind: 'page', page: '/families/123/berichten' })).toBe(false);
  expect(accepts({ kind: 'page', page: 'start', referrer: 'https://voorbeeld.be' })).toBe(false);
  expect(accepts({ kind: 'error', page: 'start', message: 'Dag oma' })).toBe(false);
});

it('takes weeks or a month', () => {
  expect(statisticsQuerySchema.parse({ weeks: '12' })).toEqual({ weeks: 12 });
  expect(statisticsQuerySchema.safeParse({ weeks: '5' }).success).toBe(false);
  expect(statisticsQuerySchema.safeParse({ month: '2027-13' }).success).toBe(false);
  expect(statisticsQuerySchema.safeParse({ weeks: '4', month: '2027-01' }).success).toBe(false);
});
