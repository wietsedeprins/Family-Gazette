import { expect, it } from 'vitest';
import {
  checkRecipientForm,
  describeExpiry,
  type Recipient,
  recipientFormValues,
} from './index.js';

const oma = {
  displayName: 'Oma Jeanne',
  line1: 'Lindestraat 12',
  postalCode: '9000',
  city: 'Gent',
};

it('turns the recipient form into an address as a whole', () => {
  const check = checkRecipientForm(oma);
  expect(check).toMatchObject({
    ok: true,
    data: { postalName: null, deliveryMode: 'print', address: { line1: 'Lindestraat 12' } },
  });
});

it('says per field what is missing, in the words of the form', () => {
  const check = checkRecipientForm({ displayName: '', postalCode: '900' });
  expect(check.ok ? [] : Object.keys(check.errors).sort()).toEqual([
    'city',
    'displayName',
    'line1',
    'postalCode',
  ]);
});

it('leaves the address out for a digital gazette, but not half of it', () => {
  const rosa = { displayName: 'Tante Rosa', deliveryMode: 'digital' };
  expect(checkRecipientForm(rosa)).toMatchObject({ ok: true, data: { address: null } });
  expect(checkRecipientForm({ ...rosa, city: 'Gent' }).ok).toBe(false);
});

it('brings a recipient through the form without losing a field', () => {
  const address = {
    line1: 'Lindestraat 12',
    line2: 'bus 3',
    postalCode: '9000',
    city: 'Gent',
    region: 'Oost-Vlaanderen',
    countryCode: 'BE',
  };
  const fields = {
    displayName: 'Oma Jeanne',
    postalName: 'Jeanne Peeters',
    address,
    locale: 'nl-BE',
    deliveryMode: 'both',
  } as const;
  const values = recipientFormValues({ ...fields, email: 'oma@voorbeeld.be' } as Recipient);
  expect(checkRecipientForm(values)).toEqual({ ok: true, data: fields });
});

it('counts the days of an invitation', () => {
  const now = Date.parse('2027-01-01T10:00:00Z');
  expect(describeExpiry('2027-01-06T09:00:00Z', now)).toBe('Uitgenodigd, nog 5 dagen geldig');
  expect(describeExpiry('2027-01-01T12:00:00Z', now)).toBe('Uitgenodigd, nog 1 dag geldig');
  expect(describeExpiry('2027-01-01T09:00:00Z', now)).toBe('De uitnodiging is verlopen');
});
