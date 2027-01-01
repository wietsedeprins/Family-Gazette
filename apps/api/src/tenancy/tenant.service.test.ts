import { expect, it } from 'vitest';
import { createSlug } from './tenant.service.js';

it('makes a readable slug that differs every time', () => {
  expect(createSlug('Familie Müller & Zoë')).toMatch(/^familie-muller-zoe-[0-9a-f]{10}$/);
  expect(createSlug('家族')).toMatch(/^krant-[0-9a-f]{10}$/);
  expect(createSlug('Peeters')).not.toBe(createSlug('Peeters'));
});
