import { expect, it } from 'vitest';
import { type AddressSheet, addressSheetHtml } from './index.js';

const sheet: AddressSheet = {
  orderNumber: 1044,
  copies: 1,
  pageCount: 4,
  periodStart: '2027-01-01',
  periodEnd: '2027-01-31',
  locale: 'nl-BE',
  recipientName: 'Oma Jeanne',
  familyName: 'Familie Peeters',
  address: {
    name: 'Jeanne Peeters',
    line1: 'Lindestraat 12',
    line2: '',
    postalCode: '9000',
    city: 'Gent',
    region: '',
    countryCode: 'BE',
  },
};
/** The lines as they are printed, from top to bottom. */
const linesOf = (html: string) =>
  [...html.matchAll(/<(?:h1|p) class="line[^>]*>(.*?)<\/(?:h1|p)>/g)].map(([, text]) => text);

it('is a ticket to whoever gets the gazette, without lines that stay empty', () => {
  expect(linesOf(addressSheetHtml(sheet))).toEqual([
    'Family Gazette',
    'Bestelling 1044',
    'Enkele reis',
    'naar Oma Jeanne',
    'Jeanne Peeters',
    'Lindestraat 12',
    '9000 Gent',
    'Januari 2027',
    'Van Familie Peeters',
    '4 bladzijden',
    'Eén exemplaar',
    'Eerste klas',
  ]);
});

it('speaks the language of whoever gets it, and names a country abroad', () => {
  const html = addressSheetHtml({
    ...sheet,
    copies: 3,
    locale: 'fr-BE',
    address: { ...sheet.address, line2: 'Bus 3', region: 'Bretagne', countryCode: 'FR' },
  });
  expect(html).toContain('<html lang="fr-BE">');
  expect(linesOf(html)).toEqual(
    expect.arrayContaining(['Aller simple', 'Bus 3', 'Bretagne', 'FRANCE', '3 exemplaires']),
  );
});

it('never takes a name for HTML, and makes a long one smaller', () => {
  const name = '<img src=x onerror=alert(1)> Van den Vandenbroucke-Abeele';
  const html = addressSheetHtml({ ...sheet, recipientName: name });
  expect(html).not.toContain('<img');
  const sizes = [...html.matchAll(/<h1[^>]*font-size:([\d.]+)pt/g)].map(([, size]) => Number(size));
  expect(sizes[0]).toBe(63);
  expect(sizes[1]).toBeLessThan(30);
});
