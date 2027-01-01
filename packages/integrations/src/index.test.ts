import { expect, it } from 'vitest';
import { createTranslationProviders, MockAiProvider, MockTranslationProvider } from './index.js';

it('translates deterministically', async () => {
  const provider = new MockTranslationProvider();
  const request = { text: 'Dag oma', sourceLocale: 'nl-BE', targetLocale: 'fr-BE' };
  const first = await provider.translate(request);
  expect(first).toEqual({ value: '[fr-BE] Dag oma', costMicros: 0 });
  expect(await provider.translate(request)).toEqual(first);
});

it('suggests a layout deterministically', async () => {
  const messages = [{ id: 'a', text: 'Dag oma', photos: [] }];
  const request = { locale: 'nl-BE', prompt: '', messages };
  const first = await new MockAiProvider().suggestLayout(request);
  expect(first.value).toContainEqual({ kind: 'headline', messageId: 'a', text: 'Dag oma' });
  expect(await new MockAiProvider().suggestLayout(request)).toEqual(first);
});

it('makes no provider when none is configured', () => {
  expect(createTranslationProviders([])).toEqual([]);
});
