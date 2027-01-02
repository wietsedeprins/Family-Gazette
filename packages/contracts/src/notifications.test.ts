import { expect, it } from 'vitest';
import {
  notificationBells,
  notificationPreferencesSchema,
  notificationTargetSchema,
  registerPushDeviceRequestSchema,
} from './index.js';

it.each([
  ['ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]', true],
  ['ExpoPushToken[a-b_c:1]', true],
  ['ExponentPushToken[]', false],
  ['https://voorbeeld.be', false],
  [`ExponentPushToken[${'x'.repeat(200)}]`, false],
])('takes %s as the address of a phone: %s', (token, valid) => {
  expect(registerPushDeviceRequestSchema.safeParse({ token }).success).toBe(valid);
});

it('opens a page of our own only', () => {
  const familyId = '4c5c8218-e6d1-4107-b303-b59fdc0ba050';
  expect(notificationTargetSchema.safeParse({ kind: 'chat', familyId }).success).toBe(true);
  expect(notificationTargetSchema.safeParse({ kind: 'gazette', familyId }).success).toBe(false);
  expect(notificationTargetSchema.safeParse({ kind: 'chat', familyId: '../x' }).success).toBe(
    false,
  );
});

it('has a bell for everything that can ring', () => {
  const kinds = notificationBells.map(({ kind }) => kind);
  expect(kinds).toEqual(Object.keys(notificationPreferencesSchema.shape));
});
