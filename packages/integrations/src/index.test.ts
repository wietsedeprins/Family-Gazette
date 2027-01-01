import { expect, it } from 'vitest';
import { MockTranslationProvider } from './index.js';

it('translates deterministically', async () => {
  const provider = new MockTranslationProvider();
  const request = { text: 'Dag oma', sourceLocale: 'nl-BE', targetLocale: 'pt-PT' };
  const first = await provider.translate(request);
  expect(first).toEqual({ text: '[pt-PT] Dag oma', provider: 'mock' });
  expect(await provider.translate(request)).toEqual(first);
});
