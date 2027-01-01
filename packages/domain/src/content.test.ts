import { describe, expect, it } from 'vitest';
import {
  detectImageType,
  hasMatchingExtension,
  hasUsableDimensions,
  messageRights,
} from './index.js';

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(
    parts.flatMap((part) =>
      typeof part === 'string' ? [...part].map((letter) => letter.charCodeAt(0)) : part,
    ),
  );

describe('detectImageType', () => {
  it.each([
    ['image/jpeg', bytes([0xff, 0xd8, 0xff, 0xe0], 'JFIF')],
    ['image/png', bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a])],
    ['image/heic', bytes([0, 0, 0, 24], 'ftypheic', [0, 0, 0, 0], 'mif1heic')],
    ['image/heic', bytes([0, 0, 0, 24], 'ftypmif1', [0, 0, 0, 0], 'mif1heic')],
    [undefined, bytes([0, 0, 0, 24], 'ftypavif', [0, 0, 0, 0], 'mif1avif')],
    // A brand name after the end of the box is just content.
    [undefined, bytes([0, 0, 0, 16], 'ftypavif', [0, 0, 0, 0], 'heic')],
    [undefined, bytes('GIF89a')],
    [undefined, bytes('<svg xmlns="http://www.w3.org/2000/svg">')],
    [undefined, bytes()],
  ])('finds %s', (type, content) => {
    expect(detectImageType(content)).toBe(type);
  });
});

it('matches the extension with the type', () => {
  expect(hasMatchingExtension('Zee.JPEG', 'image/jpeg')).toBe(true);
  expect(hasMatchingExtension('IMG_1.HEIC', 'image/heic')).toBe(true);
  expect(hasMatchingExtension('zee.png', 'image/jpeg')).toBe(false);
  expect(hasMatchingExtension('zee', 'image/jpeg')).toBe(false);
});

it('refuses specks and giants', () => {
  expect(hasUsableDimensions(4_032, 3_024)).toBe(true);
  expect(hasUsableDimensions(4_032, 199)).toBe(false);
  expect(hasUsableDimensions(10_000, 8_001)).toBe(false);
});

it.each([
  ['the author', 'me', 'contributor', false, [true, true, true]],
  ['the author, once printed', 'me', 'contributor', true, [false, true, false]],
  ['an author who may only read now', 'me', 'reader', false, [false, false, false]],
  ['another contributor', 'other', 'contributor', false, [false, false, false]],
  ['an editor', 'other', 'editor', false, [false, true, false]],
  ['an admin', 'other', 'family_admin', false, [false, true, true]],
] as const)('%s', (_who, authorId, role, frozen, rights) => {
  const found = messageRights({ userId: 'me', role }, { authorId, frozen });
  expect([found.canEdit, found.canArchive, found.canDelete]).toEqual(rights);
});
