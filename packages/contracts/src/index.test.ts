import { expect, it } from 'vitest';
import { healthResponseSchema } from './index.js';

it('rejects an unknown dependency status', () => {
  const body = { status: 'ok', dependencies: { database: 'maybe', redis: 'up' } };
  expect(healthResponseSchema.safeParse(body).success).toBe(false);
});
