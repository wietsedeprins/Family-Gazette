import { expect, it } from 'vitest';
import { fitSize, measure, typeset, unsupportedCharacters, wrap } from './text.js';

it('breaks between words, and in a word that is wider than the line', () => {
  const text = 'De parasol is verder geraakt dan ik.';
  const lines = wrap(text, 'body', 4, 30);
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.join(' ')).toBe(text);
  for (const line of lines) expect(measure(line, 'body', 4)).toBeLessThanOrEqual(30);
  const long = wrap('a'.repeat(200), 'body', 4, 30);
  expect(long.join('')).toBe('a'.repeat(200));
  expect(long.length).toBeGreaterThan(5);
  expect(wrap('👨‍👩‍👧‍👦'.repeat(20), 'body', 4, 30).join('')).toBe('👨‍👩‍👧‍👦'.repeat(20));
});

it('keeps French punctuation with its word and leaves Dutch alone', () => {
  expect(typeset('Bonjour ! « Oui »', 'fr-BE')).toEqual(['Bonjour\u202F! «\u202FOui\u202F»']);
  expect(typeset('Dag  oma !\n\n\nKus', 'nl-BE')).toEqual(['Dag oma !', 'Kus']);
});

it('knows what it can print', () => {
  expect(unsupportedCharacters('Één café, 50 € 🎂 Zoë Дом')).toEqual([]);
  expect(unsupportedCharacters('مرحبا')).not.toEqual([]);
});

it('makes a title smaller until it fits', () => {
  expect(fitSize('Oma', 'display', 20, 200)).toBe(20);
  expect(
    measure(
      'Familie Van den Broeck',
      'display',
      fitSize('Familie Van den Broeck', 'display', 20, 100),
    ),
  ).toBeLessThanOrEqual(100);
});
