import { describe, expect, it } from 'vitest';
import { canAdministerPlatform, isSupportActive, workQueues } from './admin.js';

describe('who runs the platform', () => {
  it.each([
    ['owner', 'platform', true],
    ['admin', 'platform', true],
    // The printing house.
    ['editor', 'platform', false],
    ['viewer', 'platform', false],
    // In charge of something else.
    ['owner', 'consumer', false],
    ['owner', 'care_organization', false],
  ] as const)('%s of %s: %s', (role, type, allowed) => {
    expect(canAdministerPlatform(role, type)).toBe(allowed);
  });
});

it('ends support access by itself', () => {
  const now = new Date('2027-01-04T10:00:00Z');
  const later = new Date('2027-01-04T10:30:00Z');
  expect(isSupportActive({ expiresAt: later, endedAt: null }, now)).toBe(true);
  expect(isSupportActive({ expiresAt: later, endedAt: null }, later)).toBe(false);
  expect(isSupportActive({ expiresAt: later, endedAt: now }, now)).toBe(false);
});

it('watches every queue once', () => {
  expect(new Set(workQueues).size).toBe(7);
});
