import { expect, it } from 'vitest';
import type { LayoutRun, TranslatedMessage, Translation } from './assistance.js';
import {
  describeMaker,
  describeProposal,
  describeSign,
  firstToReview,
  lastMonth,
  previewPage,
  toTranslate,
} from './assistance-forms.js';

const day = '2027-01-01T12:00:00.000Z';
const made: Translation = {
  id: 't',
  messageId: 'm',
  locale: 'fr-BE',
  version: 1,
  status: 'ready',
  failure: null,
  reviewStatus: 'machine',
  body: 'Bonjour',
  sourceLocale: 'nl-BE',
  outdated: false,
  provider: 'mock',
  providerVersion: '1',
  createdAt: day,
  completedAt: day,
  reviewedAt: null,
  reviewerName: null,
  updatedAt: day,
};
function row(id: string, translation: Partial<Translation> | null, message = {}) {
  return {
    message: { id, body: 'Dag', sourceLocale: 'nl-BE', canTranslate: true, ...message },
    translation: translation && { ...made, ...translation },
  } as TranslatedMessage;
}

it.each([
  [row('1', null), 'blank', 'Nog niet vertaald'],
  [row('1', { status: 'queued' }), 'blank', 'Wordt vertaald'],
  [row('1', { status: 'failed' }), 'red', 'Niet gelukt'],
  [row('1', {}), 'yellow', 'Lees na'],
  [row('1', { reviewStatus: 'reviewed' }), 'yellow', 'Lees na'],
  [row('1', { reviewStatus: 'approved' }), 'blue', 'Goedgekeurd'],
  // Approved before the message changed: nobody saw how the two fit together now.
  [row('1', { reviewStatus: 'approved', outdated: true }), 'yellow', 'Het bericht veranderde'],
  [row('1', null, { sourceLocale: 'fr-FR' }), 'own', 'Staat al in het Frans'],
  [row('1', null, { body: '' }), 'own', 'Alleen foto’s'],
] as const)('gives a message its sign (%#)', (one, tone, label) =>
  expect(describeSign(one, 'fr-BE')).toEqual({ tone, label }),
);

it('opens what waits for a person, and asks only for what is missing', () => {
  const rows = [
    row('approved', { reviewStatus: 'approved' }),
    row('missing', null),
    row('busy', { status: 'queued' }),
    row('failed', { status: 'failed' }),
    row('of someone else', null, { canTranslate: false }),
    row('machine', {}),
  ];
  expect(firstToReview(rows, 'fr-BE')?.message.id).toBe('machine');
  expect(firstToReview(rows.slice(0, 5), 'fr-BE')?.message.id).toBe('missing');
  expect(firstToReview([], 'fr-BE')).toBeUndefined();
  expect(toTranslate(rows, 'fr-BE')).toEqual(['missing', 'failed']);
});

it('never hides that software made the words', () => {
  expect(describeMaker(made)).toBe('Frans, vertaald door software');
  const approved = { ...made, reviewStatus: 'approved' as const, reviewerName: 'Lotte' };
  expect(describeMaker(approved)).toBe('Frans, goedgekeurd door Lotte');
});

it('previews the first page without what was turned down', () => {
  const suggestion = (proposal: LayoutRun['suggestions'][number]['proposal'], status = 'pending') =>
    ({ id: 's', status, decidedAt: null, proposal }) as LayoutRun['suggestions'][number];
  const grouping = { kind: 'grouping' as const, pages: [['a'], ['b', 'c']] };
  const headline = { kind: 'headline' as const, messageId: 'a', text: 'Vent de face' };
  const run = { messageIds: ['a', 'b', 'c', 'd'], suggestions: [suggestion(headline)] };
  expect(previewPage(run)).toMatchObject({ headline: 'Vent de face', messageIds: ['a', 'b', 'c'] });
  const decided = {
    ...run,
    suggestions: [suggestion(headline, 'rejected'), suggestion(grouping, 'accepted')],
  };
  expect(previewPage(decided)).toMatchObject({ headline: undefined, messageIds: ['a'] });
  expect(describeProposal(grouping, () => undefined)).toMatchObject({
    title: 'Alles op 2 bladzijden',
    detail: 'Berichten per bladzijde: 1, 2.',
  });
});

it('fills in the last month by the Belgian day', () => {
  expect(lastMonth(new Date('2027-03-31T23:30:00Z'))).toEqual({
    periodStart: '2027-03-02',
    periodEnd: '2027-04-01',
  });
});
