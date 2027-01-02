import { sameLanguage } from '@fgos/domain';
import { z } from 'zod';
import type { ContentSnapshot } from './content.js';
import type { LayoutSnapshot } from './layout.js';
import { unsupportedCharacters } from './text.js';

/** An edition with an `error` cannot be approved; a `warning` is for a person to judge. */
export const issueSchema = z.strictObject({
  code: z.enum([
    'photo_missing',
    'photo_low_resolution',
    'text_outside_safe_area',
    'text_overflow',
    'not_translated',
    'unsupported_characters',
  ]),
  severity: z.enum(['warning', 'error']),
  page: z.number().int(),
  messageId: z.uuid().nullable(),
  mediaId: z.uuid().nullable(),
  /** Of a photo in this size on paper. */
  dpi: z.number().int().nullable(),
});
export type Issue = z.infer<typeof issueSchema>;

/** Below this a photo looks blurred on paper. Printers like to see 300. */
export const minimumDpi = 150;

const MM_PER_INCH = 25.4;
/** Of the body text; enough to see that a line hangs over the edge. */
const lineHeightMm = 6;

/** The pixels per inch that are left after the photo is cut to fill its frame. */
export const dpiOf = (
  photo: { width: number; height: number },
  frame: { w: number; h: number },
): number => Math.floor(Math.min(photo.width / frame.w, photo.height / frame.h) * MM_PER_INCH);

/** What can be said about the pages without drawing them. */
export function inspectLayout(layout: LayoutSnapshot, content: ContentSnapshot): Issue[] {
  const { trimWidthMm, trimHeightMm, safeAreaMm } = layout.spec;
  const photos = new Map(
    content.messages.flatMap((message) =>
      message.photos.map((photo) => [photo.mediaId, { ...photo, messageId: message.id }] as const),
    ),
  );
  const messages = new Map(content.messages.map((message) => [message.id, message]));
  const none = { messageId: null, mediaId: null, dpi: null };
  const issues: Issue[] = [];

  for (const { number: page, cards, photos: loose, birthdays, bells = [] } of layout.pages) {
    for (const frame of [...loose, ...cards.flatMap((card) => card.photos)]) {
      const photo = photos.get(frame.mediaId);
      if (!photo) continue;
      const dpi = dpiOf(photo, frame);
      if (dpi >= minimumDpi) continue;
      const { mediaId, messageId } = photo;
      issues.push({
        ...none,
        code: 'photo_low_resolution',
        severity: 'warning',
        page,
        messageId,
        mediaId,
        dpi,
      });
    }
    const names = [birthdays?.first, ...(birthdays?.others ?? []), ...bells].map(
      (item) => item?.title ?? '',
    );
    if (unsupportedCharacters(names.join('')).length > 0) {
      issues.push({ ...none, code: 'unsupported_characters', severity: 'warning', page });
    }
    for (const { messageId, part, lines } of cards) {
      const isOutside = lines.some(
        ({ x, y, w }) =>
          x < safeAreaMm ||
          y < safeAreaMm ||
          x + w > trimWidthMm - safeAreaMm ||
          y + lineHeightMm > trimHeightMm - safeAreaMm,
      );
      if (isOutside) {
        issues.push({
          ...none,
          code: 'text_outside_safe_area',
          severity: 'error',
          page,
          messageId,
        });
      }
      const message = messages.get(messageId);
      if (!message || part > 0) continue;
      if (message.text !== '' && !sameLanguage(message.textLocale, layout.locale)) {
        issues.push({ ...none, code: 'not_translated', severity: 'warning', page, messageId });
      }
      if (
        unsupportedCharacters(`${message.text}${message.original?.text ?? ''}${message.authorName}`)
          .length > 0
      ) {
        issues.push({
          ...none,
          code: 'unsupported_characters',
          severity: 'warning',
          page,
          messageId,
        });
      }
    }
  }
  return issues;
}
