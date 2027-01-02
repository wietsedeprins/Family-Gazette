import { expect, it } from 'vitest';
import {
  addressLine,
  describeOrder,
  printHeadline,
  printStops,
  productionGroupOf,
  productionGroups,
  publicationName,
} from './print-forms.js';
import type { PrintOrder } from './printing.js';

const order = {
  publicationType: 'gazette',
  periodStart: '2027-01-01',
  periodEnd: '2027-01-31',
  status: 'queued',
  recipient: { id: 'r', displayName: 'Oma Jeanne' },
  createdAt: '2027-01-03T10:00:00.000Z',
  printedAt: null,
  shippedAt: null,
  deliveredAt: null,
} satisfies Partial<PrintOrder>;
const states = (change: Partial<PrintOrder>) =>
  printStops({ ...order, ...change }).map(({ state }) => state);

it.each([
  [{}, 'de krant van januari 2027'],
  [{ periodStart: '2027-01-05' }, 'de krant van 5 januari tot 31 januari 2027'],
  [
    { publicationType: 'yearbook', periodStart: '2026-01-01', periodEnd: '2026-12-31' },
    'het jaarboek van 2026',
  ],
] as const)('has a name for what is printed', (change, name) =>
  expect(publicationName({ ...order, ...change })).toBe(name),
);

it('says in one sentence how far it is', () => {
  expect(printHeadline({ ...order, status: 'shipped' })).toBe(
    'De krant van januari 2027 is vertrokken',
  );
});

it('says how many there are, and for whom', () => {
  const describe = (copies: number) => describeOrder({ ...order, copies, number: 1044 });
  expect(describe(1)).toBe('Eén exemplaar voor Oma Jeanne, bestelling 1044.');
  expect(describe(3)).toBe('3 exemplaren voor Oma Jeanne, bestelling 1044.');
});

it('moves along the signs', () => {
  expect(states({})).toEqual(['here', 'ahead', 'ahead', 'ahead']);
  expect(states({ status: 'printing' })).toEqual(['passed', 'here', 'ahead', 'ahead']);
  expect(states({ status: 'shipped' })).toEqual(['passed', 'passed', 'here', 'ahead']);
  expect(states({ status: 'delivered' })).toEqual(['passed', 'passed', 'passed', 'passed']);
  expect(states({ status: 'failed' })).toEqual(['here', 'ahead', 'ahead', 'ahead']);
  expect(states({ status: 'cancelled' })).toEqual([]);
});

it('says when each step was, in Belgium, and what a printer did not tell', () => {
  const stops = printStops({ ...order, status: 'shipped', shippedAt: '2027-01-05T23:30:00.000Z' });
  expect(stops.map(({ label, when }) => `${label}: ${when}`)).toEqual([
    'Besteld: zondag 3 januari',
    'Gedrukt: klaar',
    'Onderweg: sinds woensdag 6 januari',
    'In de bus bij Oma Jeanne: nog even geduld',
  ]);
});

it('writes an address on one line, with the country when it is another one', () => {
  const address = {
    name: 'Jeanne Peeters',
    line1: 'Lindestraat 12',
    line2: '',
    postalCode: '9000',
    city: 'Gent',
    region: '',
    countryCode: 'BE',
  };
  expect(addressLine(address)).toBe('Lindestraat 12, 9000 Gent');
  expect(addressLine({ ...address, countryCode: 'NL' })).toBe('Lindestraat 12, 9000 Gent, NL');
});

it('puts every order that is not cancelled in a group of the board', () => {
  expect(productionGroupOf('submitted')).toBe('to_print');
  expect(productionGroupOf('cancelled')).toBeUndefined();
  expect(productionGroups).toContain(productionGroupOf('printed'));
});
