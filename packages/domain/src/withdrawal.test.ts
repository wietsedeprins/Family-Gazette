import { describe, expect, it } from 'vitest';
import {
  canWithdraw,
  findReceiptNumber,
  lastRefundDay,
  lastWithdrawalDay,
  withdrawalDaysLeft,
} from './withdrawal.js';

describe('The days to think it over', () => {
  // Half past midnight on 5 January in Belgium.
  const paidAt = new Date('2027-01-04T23:30:00Z');

  it('are fourteen whole days in Belgium', () => {
    expect(lastWithdrawalDay(paidAt)).toBe('2027-01-19');
    const last = new Date('2027-01-19T22:59:00Z');
    expect(canWithdraw({ purpose: 'start', paidAt }, last)).toBe(true);
    expect(withdrawalDaysLeft(paidAt, last)).toBe(0);
    const over = new Date('2027-01-19T23:00:00Z');
    expect(canWithdraw({ purpose: 'start', paidAt }, over)).toBe(false);
    expect(withdrawalDaysLeft(paidAt, over)).toBe(-1);
  });

  it('count for what is new, and not for a renewal', () => {
    const may = (purpose: 'start' | 'change' | 'gift' | 'renewal') =>
      canWithdraw({ purpose, paidAt }, paidAt);
    expect([may('start'), may('change'), may('gift'), may('renewal')]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it('are followed by fourteen days to pay back', () => {
    expect(lastRefundDay(new Date('2027-03-28T12:00:00Z'))).toBe('2027-04-11');
  });
});

it('finds the number of a receipt in what somebody typed', () => {
  expect(findReceiptNumber('bon nr. 2027-000018, van oma')).toBe('2027-000018');
  expect(findReceiptNumber('12027-0000189')).toBeUndefined();
  expect(findReceiptNumber('het abonnement')).toBeUndefined();
});
