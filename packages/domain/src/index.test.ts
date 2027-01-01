import { expect, it } from 'vitest';
import { editionStatuses, isEditionEditable } from './index.js';

it('freezes an edition from approval onwards', () => {
  expect(editionStatuses.filter(isEditionEditable)).toEqual(['draft', 'composing', 'review']);
});
