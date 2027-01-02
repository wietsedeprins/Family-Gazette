import { expect, it } from 'vitest';
import {
  birthdayValues,
  checkBirthdayForm,
  closingDayFrom,
  closingDayOptions,
  dayOf,
  describeBirthday,
  describeClosing,
  monthOptions,
} from './index.js';

const noor = {
  id: '00000000-0000-4000-8000-000000000001',
  familyId: '00000000-0000-4000-8000-000000000002',
  name: 'Noor',
  day: 11,
  month: 1,
  year: 2021,
  next: { date: '2027-01-11', age: 6 },
  updatedAt: '2027-01-02T10:00:00.000Z',
};

it('says who, when, and how long it still takes', () => {
  expect(describeBirthday(noor, '2027-01-02')).toEqual({
    title: 'Noor wordt 6',
    when: 'Maandag 11 januari, over 9 dagen',
    age: 6,
  });
  expect(describeBirthday(noor, '2027-01-11').when).toBe('Maandag 11 januari, vandaag');
  expect(describeBirthday(noor, '2027-01-10').when).toBe('Maandag 11 januari, morgen');
  expect(describeBirthday(noor, '2026-11-01').when).toBe('Maandag 11 januari');
  const ageless = { ...noor, year: null, next: { ...noor.next, age: null } };
  expect(describeBirthday(ageless, '2027-01-02').title).toBe('Noor is jarig');
});

it('turns a form into a date, and says what is wrong with it', () => {
  expect(checkBirthdayForm(birthdayValues(noor))).toEqual({
    ok: true,
    data: { name: 'Noor', day: 11, month: 1, year: 2021 },
  });
  expect(checkBirthdayForm({ name: 'Noor', day: '29', month: '2', year: ' ' })).toMatchObject({
    data: { year: null },
  });
  expect(checkBirthdayForm({ name: '', day: '31', month: '4', year: '' })).toMatchObject({
    errors: { name: expect.stringContaining('naam') },
  });
  expect(checkBirthdayForm({ name: 'Noor', day: '31', month: '4', year: '' })).toMatchObject({
    errors: { day: expect.stringContaining('bestaat niet') },
  });
  expect(checkBirthdayForm({ name: 'Noor', day: '3', month: '4', year: 'lang' })).toMatchObject({
    errors: { year: expect.stringContaining('1939') },
  });
  expect(monthOptions[0]).toEqual({ value: '1', label: 'Januari' });
});

it('tells when the gazette closes', () => {
  const closing = {
    closesOn: '2027-01-31',
    daysLeft: 3,
    messages: 4,
    wroteMyself: false,
    gazetteName: 'Oma Jeanne',
    later: [],
  };
  expect(describeClosing({ closing }, 'Familie Peeters')).toEqual({
    title: 'De krant van Familie Peeters sluit over 3 dagen',
    text: 'Er hangen 4 berichten aan de waslijn. Is er nog nieuws?',
  });
  expect(describeClosing({ closing: { ...closing, daysLeft: 0, messages: 1 } }, 'X')).toEqual({
    title: 'De krant van X sluit vandaag',
    text: 'Er hangt 1 bericht aan de waslijn. Is er nog nieuws?',
  });
  expect(describeClosing({ closing: null }, 'X')).toBeUndefined();
  expect(closingDayOptions.map(({ value }) => closingDayFrom(value))).toHaveLength(32);
  expect(closingDayFrom('')).toBeNull();
  expect(closingDayFrom('15')).toBe(15);
});

it('takes the day of the clock where somebody is', () => {
  const late = new Date('2027-01-02T23:30:00.000Z');
  expect(dayOf(late)).toBe('2027-01-03');
  expect(dayOf(late, 'UTC')).toBe('2027-01-02');
});
