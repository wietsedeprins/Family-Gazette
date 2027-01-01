import { expect, it } from 'vitest';
import {
  chatBodyMaxLength,
  chatChangesQuerySchema,
  chatHistoryQuerySchema,
  chatReportSchema,
  sendChatMessageRequestSchema,
} from './index.js';

const photo = '0195d1c0-0000-4000-8000-000000000001';

it('needs words or a photo, and not too many words', () => {
  const accepts = (body: object) => sendChatMessageRequestSchema.safeParse(body).success;
  expect(accepts({ body: 'Dag' })).toBe(true);
  expect(accepts({ attachmentMediaId: photo })).toBe(true);
  expect(accepts({ body: '  ' })).toBe(false);
  expect(accepts({ body: 'a'.repeat(chatBodyMaxLength) })).toBe(true);
  expect(accepts({ body: 'a'.repeat(chatBodyMaxLength + 1) })).toBe(false);
});

it('reads places in the conversation from the address', () => {
  expect(chatHistoryQuerySchema.parse({ cursor: '12' })).toEqual({ cursor: 12, limit: 25 });
  expect(chatHistoryQuerySchema.parse({})).toEqual({ limit: 25 });
  for (const after of ['-1', '1.5', 'x', '99999999999']) {
    expect(chatChangesQuerySchema.safeParse({ after }).success).toBe(false);
  }
});

it('never tells an admin who reported a message', () => {
  const names = Object.keys(chatReportSchema.shape);
  expect(names.filter((name) => /report(er|edBy)/i.test(name))).toEqual([]);
});
