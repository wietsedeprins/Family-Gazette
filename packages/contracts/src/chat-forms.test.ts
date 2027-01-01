import { expect, it } from 'vitest';
import {
  chatDay,
  describeChatDay,
  describeChatMoment,
  describeReaders,
  describeSilence,
  describeUnread,
} from './chat-forms.js';

const now = new Date('2027-03-14T12:00:00Z');

it.each([
  ['2027-03-13T23:30:00Z', 'Vandaag'],
  ['2027-03-13T22:30:00Z', 'Gisteren'],
  ['2027-03-08T10:00:00Z', 'maandag 8 maart'],
  ['2026-12-31T10:00:00Z', 'donderdag 31 december 2026'],
])('says that %s is %s in Belgium', (moment, day) =>
  expect(describeChatDay(moment, now)).toBe(day),
);

it('tells days apart by Belgian midnight', () => {
  expect(chatDay('2027-03-13T22:59:00Z')).not.toBe(chatDay('2027-03-13T23:01:00Z'));
});

it('says when, and that it was changed', () => {
  const createdAt = '2027-03-14T13:02:00Z';
  expect(describeChatMoment({ createdAt, editedAt: null })).toBe('14.02');
  expect(describeChatMoment({ createdAt, editedAt: createdAt })).toBe('14.02, aangepast');
});

it('counts in words', () => {
  expect([1, 4, 14].map(describeReaders)).toEqual([
    'Je bent hier nog alleen.',
    'Alleen jullie vier lezen mee.',
    'Alleen jullie 14 lezen mee.',
  ]);
  expect([1, 2, 100].map(describeUnread)).toEqual([
    '1 nieuw bericht',
    '2 nieuwe berichten',
    '99+ nieuwe berichten',
  ]);
});

it('explains why someone cannot write', () => {
  const room = { id: '', familyId: '', name: '', unreadCount: 0, revision: 0 };
  expect(describeSilence({ ...room, canWrite: true, blocked: false })).toBeUndefined();
  expect(describeSilence({ ...room, canWrite: false, blocked: false })).toMatch(/leest/);
  expect(describeSilence({ ...room, canWrite: false, blocked: true })).toMatch(/beheerder/);
});
