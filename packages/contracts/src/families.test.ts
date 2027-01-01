import { expect, it } from 'vitest';
import {
  createFamilyRequestSchema,
  createRecipientRequestSchema,
  updateRecipientRequestSchema,
} from './index.js';

const address = { line1: 'Lindestraat 12', postalCode: '9000', city: 'Gent' };
const recipient = { displayName: 'Oma Jeanne', address };
const accepts = (body: unknown) => createRecipientRequestSchema.safeParse(body).success;

it('fills in what a Belgian recipient on paper leaves out', () => {
  expect(createRecipientRequestSchema.parse(recipient)).toMatchObject({
    deliveryMode: 'print',
    locale: 'nl-BE',
    postalName: null,
    address: { ...address, countryCode: 'BE' },
  });
});

it('wants an address for paper, not for a digital gazette', () => {
  expect(accepts({ displayName: 'Tante Rosa' })).toBe(false);
  expect(accepts({ displayName: 'Tante Rosa', deliveryMode: 'both' })).toBe(false);
  expect(accepts({ displayName: 'Tante Rosa', deliveryMode: 'digital' })).toBe(true);
});

it('checks postal codes only where it knows the format', () => {
  const at = (postalCode: string, countryCode: string) =>
    accepts({ ...recipient, address: { ...address, postalCode, countryCode } });
  expect(at('900', 'BE')).toBe(false);
  expect(at('NW6 1AA', 'BE')).toBe(false);
  expect(at('NW6 1AA', 'GB')).toBe(true);
});

it('refuses an update that changes nothing, and leaves absent fields absent', () => {
  const updatedAt = '2027-01-01T10:00:00.000Z';
  expect(updateRecipientRequestSchema.safeParse({ updatedAt }).success).toBe(false);
  const change = { updatedAt, displayName: 'Oma' };
  expect(updateRecipientRequestSchema.parse(change)).toEqual(change);
});

it('only knows real time zones', () => {
  const family = { tenantId: crypto.randomUUID(), name: 'Familie Peeters' };
  expect(createFamilyRequestSchema.parse(family).timezone).toBe('Europe/Brussels');
  const made = { ...family, timezone: 'Europe/Gent' };
  expect(createFamilyRequestSchema.safeParse(made).success).toBe(false);
});
