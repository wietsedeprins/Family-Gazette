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
