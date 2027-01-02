import type { ContentMessage, ContentPhoto, ContentSnapshot } from './content.js';

/** Only for tests: ids that are easy to recognise. */
export const idOf = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

export const photo = (number: number, width = 4_000, height = 3_000): ContentPhoto => ({
  mediaId: idOf(number),
  width,
  height,
});

export const message = (number: number, change: Partial<ContentMessage> = {}): ContentMessage => ({
  id: idOf(number),
  authorName: 'Karim',
  messageType: 'family_update',
  date: '2027-01-14',
  text: `Bericht ${number}. De parasol is verder geraakt dan ik.`,
  textLocale: 'nl-BE',
  original: null,
  photos: [],
  ...change,
});

export const content = (change: Partial<ContentSnapshot> = {}): ContentSnapshot => ({
  schema: 1,
  publicationType: 'gazette',
  title: null,
  locale: 'nl-BE',
  periodStart: '2027-01-01',
  periodEnd: '2027-01-31',
  familyName: 'Familie Peeters',
  recipientName: 'Oma Jeanne',
  grouping: 'month',
  messages: [1, 2, 3, 4].map((number) => message(number, { photos: [photo(100 + number)] })),
  birthdays: [],
  nextClosing: null,
  publisher: null,
  choices: { template: 'even', pages: null, headline: null, crops: [], arrangements: [] },
  ...change,
});

export const longText = Array.from(
  { length: 40 },
  (_, at) => `Zin ${at} gaat over de tent in De Panne en over de haringen in de garage.`,
).join(' ');
