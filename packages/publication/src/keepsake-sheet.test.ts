import { expect, it } from 'vitest';
import { keepsakeSheetHtml } from './index.js';

const sheet = {
  name: 'Lotte Peeters',
  madeAt: new Date('2027-01-02T23:30:00Z'),
  messages: 48,
  photos: 1,
  gazettes: 12,
  yearbooks: 0,
};
const linesOf = (html: string) =>
  [...html.matchAll(/<(?:h1|p) class="line[^>]*>(.*?)<\/(?:h1|p)>/g)].map(([, text]) => text);

it('says whose data it is, from when, and how much', () => {
  expect(linesOf(keepsakeSheetHtml(sheet))).toEqual([
    'Family Gazette',
    'Alles van',
    'Lotte Peeters',
    'Jouw gegevens bij Family Gazette, opgehaald op 3 januari 2027',
    '48',
    'berichten',
    '1',
    'foto',
    '12',
    'kranten',
    '0',
    'jaarboeken',
  ]);
});

it('never takes a name for HTML', () => {
  const html = keepsakeSheetHtml({ ...sheet, name: '<img src=x onerror=alert(1)>' });
  expect(html).not.toContain('<img');
});
