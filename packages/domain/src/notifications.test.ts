import { expect, it } from 'vitest';
import { defaultNotificationPreferences, mayRing, notificationKinds } from './index.js';

it.each([
  ['2027-01-14T06:59:00Z', false],
  ['2027-01-14T07:00:00Z', true],
  ['2027-01-14T19:59:00Z', true],
  ['2027-01-14T20:00:00Z', false],
  // Summer time.
  ['2027-07-14T06:00:00Z', true],
  ['2027-07-14T19:00:00Z', false],
])('at %s a phone in Brussels may ring: %s', (now, may) => {
  expect(mayRing('Europe/Brussels', new Date(now))).toBe(may);
});

it('follows the clock of the family', () => {
  expect(mayRing('America/New_York', new Date('2027-01-14T09:00:00Z'))).toBe(false);
});

it('rings for everything but the chat, unless somebody chooses', () => {
  const on = notificationKinds.filter((kind) => defaultNotificationPreferences[kind]);
  expect(on).toEqual(['closing', 'birthdays', 'messages', 'gazette']);
});
