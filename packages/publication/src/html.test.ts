import { expect, it } from 'vitest';
import { content, idOf, message, photo } from './fixtures.js';
import { composeLayout, editionHtml, photosOn, printSpecFor, templateFor } from './index.js';

const spec = printSpecFor('mock', 'gazette');
const draw = (
  change: Parameters<typeof content>[0],
  bleed = false,
  missing: string[] = [],
  version = 6,
) => {
  const snapshot = content(change);
  const layout = composeLayout(snapshot, spec, templateFor('gazette', 'kiosk', version));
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
  const { html, layout } = draw(
    { messages: [1, 2, 3, 4, 5, 6].map((at) => message(at)) },
    false,
    [],
    4,
  );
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

it('hangs a page of photos from white lines in the darkroom', () => {
  const messages = Array.from({ length: 14 }, (_, at) =>
    message(at + 1, { photos: [photo(100 + at)] }),
  );
  const { html, layout } = draw({ messages, familyName: '<i>Peeters' }, false, [], 4);
  const page = html.split('<section').find((part) => part.includes('Vers ontwikkeld')) ?? '';
  expect(page).toContain('background:#7C1A22');
  expect(page).toContain('Uit de donkere kamer van &#60;i&#62;Peeters');
  const darkroom = layout.pages.find(({ kind }) => kind === 'darkroom');
  const rows = new Set(darkroom?.cards.map(({ y }) => y)).size;
  expect(page.match(/viewBox="0 0 1000 40"/g)).toHaveLength(rows);
  expect(page.match(/class="tilted"/g)).toHaveLength(darkroom?.cards.length ?? 0);
  expect(page).not.toMatch(/Gradient|filter:|<image/);
});

it('puts a cake on the counter for every birthday, and a long name on two lines', () => {
  const long = 'Oudtante <i>Marie-Antoinette Vandenbroucke-De Smedt';
  const birthdays = ['Noor', 'Karim', long].map((name) => ({ name, date: '2027-02-11', age: 6 }));
  const { html } = draw({ birthdays });
  const page = html.split('<section').find((part) => part.includes('Taart in februari')) ?? '';
  expect(page.match(/viewBox="0 16 220 216"/g)).toHaveLength(3);
  expect(page).toContain('Noor wordt 6');
  expect(page).toContain('&#60;i&#62;Marie-Antoinette…');
  expect(page).not.toMatch(/<i>|Gradient|filter:|<image/);
  const sizes = [...page.matchAll(/font-size:([\d.]+)pt/g)].map(([, size]) => Number(size));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
});

it('rings for what is coming, and leaves room to write back', () => {
  const long = 'Oudtante <i>Marie-Antoinette Vandenbroucke-De Smedt van de Kust';
  const birthdays = ['Noor', long].map((name) => ({ name, date: '2027-02-11', age: 6 }));
  for (const locale of ['nl-BE', 'fr-BE', 'de-BE', 'en-GB']) {
    const { html, layout } = draw({ locale, birthdays, nextClosing: '2027-02-28' });
    const title = layout.words.belfry?.question.slice(0, 8) ?? 'niets';
    const page = html.split('<section').find((part) => part.includes(title)) ?? '';
    expect(page).toContain('&#60;i&#62;Marie-Antoinette');
    expect(page).not.toMatch(/<i>|Gradient|filter:|<image/);
    const lines = [...page.matchAll(/class="line[^>]*top:([\d.]+)mm[^>]*font-size:([\d.]+)pt/g)];
    expect(Math.min(...lines.map(([, , size]) => Number(size)))).toBeGreaterThanOrEqual(12);
    expect(Math.max(...lines.map(([, top]) => Number(top)))).toBeLessThanOrEqual(284);
  }
});

it('ends with our front door, on which nothing runs off its place', () => {
  const long = 'Oudtante <i>Marie-Antoinette Vandenbroucke-De Smedt';
  const publisher = {
    name: '<i>Krant BV',
    address: 'Dorpsstraat 1, 9000 Gent',
    phone: '09 000 00 00',
    email: 'hallo@krant.test',
  };
  for (const locale of ['nl-BE', 'fr-BE', 'de-BE', 'en-GB']) {
    const messages = Array.from({ length: 20 }, (_, at) =>
      message(at + 1, { authorName: `${long} ${at}` }),
    );
    const { html } = draw({ locale, messages, publisher, recipientName: long });
    const page = html.split('<section').at(-1) ?? '';
    expect(page).toContain('viewBox="-34 0 398 608"');
    expect(page).toContain('09 000 00 00');
    expect(page).toContain('&#60;i&#62;Krant BV');
    expect(page).not.toMatch(/<i>|Gradient|filter:|<image/);
    const lines = [...page.matchAll(/class="line[^>]*top:([\d.]+)mm[^>]*font-size:([\d.]+)pt/g)];
    expect(Math.max(...lines.map(([, top]) => Number(top)))).toBeLessThanOrEqual(284);
    expect(Math.min(...lines.map(([, , size]) => Number(size)))).toBeGreaterThanOrEqual(12);
  }
});

it('hangs whole photos in frames on striped wallpaper, each from its own string', () => {
  const messages = Array.from({ length: 12 }, (_, at) =>
    message(at + 1, { photos: at % 4 === 3 ? [] : [photo(100 + at)] }),
  );
  const { html, layout } = draw({ messages });
  const pages = html.split('<section').slice(1);
  for (const { number, cards, hanging } of layout.pages.filter(({ kind }) => kind === 'wall')) {
    const page = pages[number - 1] ?? '';
    const framed = cards.reduce((total, { photos }) => total + Math.max(1, photos.length), 0);
    expect(page.match(/viewBox="0 0 52 16"/g)).toHaveLength(framed);
    expect(page).toContain('preserveAspectRatio="none"');
    expect(page).toContain('background:#4E2A1C');
    expect(page.includes('color:#FFFFFF')).toBe(true);
    expect(hanging?.wall).toBeDefined();
    expect(page).not.toMatch(/gradient|filter:|<image/i);
  }
});
