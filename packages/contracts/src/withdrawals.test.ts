import { describe, expect, it } from 'vitest';
import {
  calendarLeaves,
  checkWithdrawalForm,
  daysLeftText,
  describePurchase,
  momentText,
  type Purchase,
  todayInBelgium,
} from './index.js';

const purchase: Purchase = {
  id: '0b6f8a2c-4b1d-4c3e-9f70-2a5b6c7d8e9f',
  purpose: 'start',
  planName: 'Op papier',
  interval: 'month',
  months: 1,
  amountMinor: 1_295,
  currency: 'EUR',
  receiptNumber: '2027-000018',
  forName: 'Familie Peeters',
  paidOn: '2027-01-04',
  lastDay: '2027-01-18',
  canWithdraw: true,
  withdrawnAt: null,
};

describe('The tear-off calendar', () => {
  it('has fourteen leaves, without the days that are over', () => {
    const leaves = calendarLeaves({ paidOn: '2027-01-04', lastDay: '2027-01-18' }, '2027-01-09');
    expect(leaves).toHaveLength(14);
    expect(leaves[0]).toEqual({
      date: '2027-01-05',
      number: '5',
      month: 'januari',
      torn: true,
    });
    expect(leaves.filter(({ torn }) => torn)).toHaveLength(4);
    expect(leaves.at(-1)?.number).toBe('18');
  });

  it('goes on into the next month', () => {
    const leaves = calendarLeaves({ paidOn: '2027-03-25', lastDay: '2027-04-08' }, '2027-03-25');
    expect(leaves[6]).toMatchObject({ number: '1', month: 'april' });
  });

  it('counts the days that are left', () => {
    expect(daysLeftText('2027-01-18', '2027-01-09')).toBe('nog 9 dagen');
    expect(daysLeftText('2027-01-18', '2027-01-17')).toBe('nog 1 dag');
    expect(daysLeftText('2027-01-18', '2027-01-18')).toBe('vandaag nog');
  });
});

it('says for every purchase what can still be done', () => {
  const on = (day: string, change: Partial<Purchase> = {}) =>
    describePurchase({ ...purchase, ...change }, day);
  expect(on('2027-01-09')).toBe('Nog 9 dagen bedenktijd, tot en met 18 januari.');
  expect(on('2027-01-18')).toBe('Vandaag is de laatste dag van je bedenktijd.');
  expect(on('2027-01-19', { canWithdraw: false })).toMatch(/liep tot en met 18 januari/);
  expect(on('2027-01-19', { canWithdraw: false, lastDay: null })).toMatch(/^Een verlenging/);
  const withdrawnAt = '2027-01-09T13:05:00Z';
  expect(on('2027-01-09', { withdrawnAt })).toBe('Herroepen op 9 januari 2027 om 14.05 uur.');
});

it('uses the day and the hour of Belgium', () => {
  expect(momentText('2027-07-01T22:30:00Z')).toBe('2 juli 2027 om 00.30 uur');
  expect(todayInBelgium(new Date('2027-07-01T22:30:00Z'))).toBe('2027-07-02');
});

it('asks for a name, an address and a purchase, and for no reason', () => {
  const filled = { name: 'Lotte', email: 'lotte@voorbeeld.be', purchase: '2027-000018' };
  expect(checkWithdrawalForm(filled)).toEqual({ ok: true, data: filled });
  const empty = checkWithdrawalForm({ name: ' ', email: 'lotte', purchase: '' });
  expect(!empty.ok && Object.keys(empty.errors).sort()).toEqual(['email', 'name', 'purchase']);
});
