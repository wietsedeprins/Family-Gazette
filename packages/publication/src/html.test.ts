import { expect, it } from 'vitest';
import { content, idOf, message, photo } from './fixtures.js';
import { composeLayout, editionHtml, photosOn, printSpecFor } from './index.js';

const spec = printSpecFor('mock', 'gazette');
const draw = (change: Parameters<typeof content>[0], bleed = false, missing: string[] = []) => {
  const snapshot = content(change);
  const layout = composeLayout(snapshot, spec);
  return { layout, html: editionHtml(layout, snapshot, { bleed, missing: new Set(missing) }) };
};

it('draws words as words, whatever they contain', () => {
  const text = 'Kijk <script>alert(1)</script> & "zo" <img src=x>';
  const { html } = draw({
    title: '<b>Krant</b>',
    messages: [message(1, { text, authorName: '</p>' })],
  });
  expect(html).not.toMatch(/<script|<b>|<img src=x/);
  expect(html).toContain('&#60;script&#62;');
});

it('makes the sheet larger for what is cut off, and keeps the page where it was', () => {
  expect(draw({}).html).toContain('@page{size:210mm 297mm');
  const { html } = draw({}, true);
  expect(html).toContain('@page{size:216mm 303mm');
  expect(html).toContain('.page{position:absolute;left:3mm;top:3mm;width:210mm');
});

it('gives each photo an address, and an empty frame to a photo that is gone', () => {
  const messages = [message(1, { photos: [photo(101), photo(102)] })];
  const { html, layout } = draw({ messages }, false, [idOf(102)]);
  expect(layout.pages.flatMap(photosOn)).toHaveLength(2);
  expect(html).toContain('src="/photos/1/0.jpg"');
  expect(html).not.toContain('src="/photos/1/1.jpg"');
  expect(html.match(/photo missing/g)).toHaveLength(1);
});

it('is the same every time', () => {
  expect(draw({}).html).toBe(draw({}).html);
});

it('hangs the cards on a bar and says nothing about the drawings to a screen reader', () => {
  const { html, layout } = draw({ messages: [1, 2, 3, 4, 5, 6].map((at) => message(at)) });
  const cards = layout.pages.flatMap((page) => page.cards);
  const pegs = cards.reduce((total, { w }) => total + (w > 100 ? 2 : 1), 0);
  const notes = layout.pages.filter(({ kind }) => kind === 'notes').length;
  expect(html.match(/viewBox="0 0 13 36"/g)).toHaveLength(pegs + 2 * notes);
  expect(html.match(/<svg/g)?.length).toBe(html.match(/aria-hidden="true"[^>]*><svg/g)?.length);
  expect(html).not.toMatch(/Gradient|filter:|<image/);
});

it('puts family photos on the papers of the kiosk, and every chapter in the rack', () => {
  const messages = [1, 2, 3].map((at) =>
    message(at, { date: `2026-0${at}-05`, photos: [photo(10 * at), photo(10 * at + 1)] }),
  );
  const snapshot = content({ publicationType: 'yearbook', messages });
  const layout = composeLayout(snapshot, printSpecFor('mock', 'yearbook'));
  const html = editionHtml(layout, snapshot, { bleed: false, missing: new Set() });
  expect(new Set(layout.pages[0]?.photos.map(({ mediaId }) => mediaId)).size).toBe(6);
  for (const name of ['Januari', 'Februari', 'Maart']) expect(html).toContain(`>${name}</p>`);
});
