import { describe, expect, it } from 'vitest';
import {
  isQuote,
  isValidLayout,
  type LayoutMessage,
  type LayoutProposal,
  sameLanguage,
  suggestLayoutByRules,
} from './index.js';

const sea: LayoutMessage = {
  id: 'zee',
  text: 'Oostende gehaald, met de wind op kop. De parasol is verder geraakt dan ik.',
  photos: [{ id: 'foto-zee', width: 900, height: 1_600 }],
};
const cake: LayoutMessage = { id: 'taart', text: 'Ik ben zes!', photos: [] };
const dog: LayoutMessage = { id: 'hond', text: null, photos: [] };
const messages = [sea, cake, dog];

describe('isQuote', () => {
  it('takes whole words in a row', () => {
    expect(isQuote('met de wind op kop', sea.text ?? '')).toBe(true);
    expect(isQuote('Ik ben zes!', 'Ik  ben\nzes!')).toBe(true);
  });

  it('refuses invented, changed or cut words', () => {
    for (const headline of ['Karim wint de koers', 'Met de wind op kop', 'wind op ko', '', '. ']) {
      expect(isQuote(headline, sea.text ?? ''), headline).toBe(false);
    }
  });
});

describe('suggestLayoutByRules', () => {
  it('always gives the same valid proposals', () => {
    const proposals = suggestLayoutByRules(messages);
    expect(proposals).toEqual([
      { kind: 'headline', messageId: 'zee', text: 'Oostende gehaald' },
      { kind: 'template', template: 'even' },
      { kind: 'grouping', pages: [['zee'], ['taart', 'hond']] },
      { kind: 'crop', messageId: 'zee', mediaId: 'foto-zee', focusX: 0.5, focusY: 0.35 },
    ]);
    expect(suggestLayoutByRules(messages)).toEqual(proposals);
    expect(isValidLayout(proposals, messages)).toBe(true);
  });

  it('has no headline without a text in the language of the gazette', () => {
    expect(suggestLayoutByRules([dog])).toEqual([{ kind: 'template', template: 'text_first' }]);
  });
});

it.each<[string, LayoutProposal[]]>([
  ['a template that does not exist', [{ kind: 'template', template: 'x' as 'even' }]],
  ['a message left out', [{ kind: 'grouping', pages: [['zee'], ['taart']] }]],
  [
    'a message twice',
    [
      {
        kind: 'grouping',
        pages: [
          ['zee', 'taart'],
          ['hond', 'zee'],
        ],
      },
    ],
  ],
  ['a message of someone else', [{ kind: 'grouping', pages: [['zee', 'taart', 'vreemd']] }]],
  ['an invented headline', [{ kind: 'headline', messageId: 'taart', text: 'Noor is jarig' }]],
  ['a headline without a text', [{ kind: 'headline', messageId: 'hond', text: 'Flip' }]],
  [
    'a crop outside the photo',
    [{ kind: 'crop', messageId: 'zee', mediaId: 'foto-zee', focusX: 2, focusY: 0 }],
  ],
  [
    'a photo of another message',
    [{ kind: 'crop', messageId: 'taart', mediaId: 'foto-zee', focusX: 0, focusY: 0 }],
  ],
  [
    'two headlines',
    [
      { kind: 'headline', messageId: 'taart', text: 'Ik ben zes' },
      { kind: 'headline', messageId: 'zee', text: 'Oostende gehaald' },
    ],
  ],
])('refuses %s', (_name, proposals) => {
  expect(isValidLayout(proposals, messages)).toBe(false);
});

it('compares languages, not regions', () => {
  expect(sameLanguage('nl-BE', 'nl-NL')).toBe(true);
  expect(sameLanguage('nl-BE', 'fr-BE')).toBe(false);
});
