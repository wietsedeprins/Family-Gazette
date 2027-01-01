import { expect, it } from 'vitest';
import {
  createMessageRequestSchema,
  createUploadRequestSchema,
  updateMessageRequestSchema,
} from './index.js';

const photo = '7d0f7a52-54c5-4b6a-8c0d-3c8f7d4f5b11';
const upload = { filename: 'zee.jpg', mimeType: 'image/jpeg', sizeBytes: 1 };

it('needs words or a photo', () => {
  expect(createMessageRequestSchema.safeParse({ body: '  ' }).success).toBe(false);
  expect(createMessageRequestSchema.parse({ mediaIds: [photo] })).toMatchObject({
    body: '',
    messageType: 'family_update',
    sourceLocale: 'nl-BE',
  });
  expect(createMessageRequestSchema.safeParse({ mediaIds: [photo, photo] }).success).toBe(false);
});

it('needs a change next to the version', () => {
  const updatedAt = '2027-01-02T09:00:00.000Z';
  expect(updateMessageRequestSchema.safeParse({ updatedAt }).success).toBe(false);
  expect(updateMessageRequestSchema.parse({ updatedAt, mediaIds: [] })).toEqual({
    updatedAt,
    mediaIds: [],
  });
});

it('only accepts image types and a complete checksum', () => {
  expect(createUploadRequestSchema.safeParse(upload).success).toBe(true);
  for (const change of [{ mimeType: 'image/svg+xml' }, { sizeBytes: 0 }, { checksum: 'abc' }]) {
    expect(createUploadRequestSchema.safeParse({ ...upload, ...change }).success).toBe(false);
  }
});
