import { expect, it } from 'vitest';
import { hang } from './hang';

it('hangs one message on a line and then two, without losing any', () => {
  const lines = hang([1, 2, 3, 4, 5], true);
  expect(lines.map(({ messages }) => messages)).toEqual([[1], [2, 3], [4], [5]]);
  expect(lines.map(({ place }) => place)).toEqual([0, 1, 3, 4]);
});

it('gives every message its own line when the letters are large', () => {
  expect(hang([1, 2, 3], false)).toHaveLength(3);
  expect(hang([], true)).toEqual([]);
});
