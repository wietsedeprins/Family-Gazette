import { expect, it } from 'vitest';
import { checkForm, healthResponseSchema, registerRequestSchema } from './index.js';

it('rejects an unknown dependency status', () => {
  const body = { status: 'ok', dependencies: { database: 'maybe', redis: 'up' } };
  expect(healthResponseSchema.safeParse(body).success).toBe(false);
});

it('says per field what to change in a form', () => {
  const check = checkForm(registerRequestSchema, {
    displayName: 'Lotte',
    email: 'lotte',
    password: 'te kort',
  });
  expect(check.ok ? {} : Object.keys(check.errors)).toEqual(['email', 'password']);
});
