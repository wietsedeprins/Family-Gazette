import { describe, expect, it } from 'vitest';
import { composeLayout, rearrangePage } from './compose.js';
import { type ContentSnapshot, contentSnapshotSchema } from './content.js';
import { content, idOf, longText, message, photo } from './fixtures.js';
import { inspectLayout } from './inspect.js';
import { type Arrangement, layoutSnapshotSchema, type LayoutSnapshot } from './layout.js';
import { printSpecFor } from './spec.js';
import { templateFor } from './template.js';

const a4 = printSpecFor('mock', 'gazette');
const square = printSpecFor('mock', 'yearbook');
const compose = (change: Partial<ContentSnapshot> = {}) => composeLayout(content(change), a4);
const cardsOf = (layout: LayoutSnapshot) => layout.pages.flatMap(({ cards }) => cards);
const textOf = (
  layout: LayoutSnapshot,
  id: string,
  styles = ['lead', 'feature', 'story', 'body'],
) =>
  cardsOf(layout)
    .filter(({ messageId }) => messageId === id)
    .flatMap(({ lines }) => lines.filter(({ style }) => styles.includes(style)))
    .map(({ text }) => text)
    .join(' ');

it('still reads a gazette from before the birthdays and the colophon', () => {
  const later = ['birthdays', 'nextClosing', 'publisher'];
  const earlier = Object.entries(content()).filter(([name]) => !later.includes(name));
  expect(contentSnapshotSchema.parse(Object.fromEntries(earlier))).toMatchObject({
    birthdays: [],
    nextClosing: null,
    publisher: null,
  });
});

/** Every card stays on the page, and no two cards touch. */
function expectTidy(layout: LayoutSnapshot) {
  const { trimWidthMm, trimHeightMm, safeAreaMm } = layout.spec;
  for (const { cards, number } of layout.pages) {
    cards.forEach((card, at) => {
      expect(card.x).toBeGreaterThanOrEqual(safeAreaMm);
      expect(card.x + card.w).toBeLessThanOrEqual(trimWidthMm - safeAreaMm);
      expect(card.y + card.h, `page ${number}`).toBeLessThanOrEqual(trimHeightMm - safeAreaMm);
      for (const { frame, ...photo } of card.photos.filter((photo) => photo.frame)) {
        expect(frame?.x).toBeLessThanOrEqual(photo.x);
        expect(frame?.y).toBeLessThanOrEqual(photo.y);
        expect((frame?.x ?? 0) + (frame?.w ?? 0)).toBeGreaterThanOrEqual(photo.x + photo.w - 0.01);
        expect((frame?.y ?? 0) + (frame?.h ?? 0)).toBeGreaterThanOrEqual(photo.y + photo.h - 0.01);
      }
      for (const { y } of card.lines) expect(y).toBeLessThan(card.y + card.h);
      for (const frame of card.photos) expect(Math.min(frame.w, frame.h)).toBeGreaterThan(15);
      for (const other of cards.slice(at + 1)) {
        const apart =
          other.x >= card.x + card.w || other.y >= card.y + card.h || card.x >= other.x + other.w;
        expect(apart, `cards on page ${number}`).toBe(true);
      }
    });
  }
}

/** The same kind of family, a bit different each time, and always the same for one seed. */
function familyOf(seed: number): Partial<ContentSnapshot> {
  let state = seed;
  const next = (max: number) => (state = (state * 48_271) % 2_147_483_647) % max;
  return {
    messages: Array.from({ length: 1 + next(30) }, (_, at) =>
      message(at + 1, {
        date: `2026-${String(1 + Math.floor(at / 3)).padStart(2, '0')}-10`,
        text: longText.slice(0, [0, 40, 120, 250, 900, 2_500][next(6)]).trim(),
        original:
          next(4) === 0 ? { text: longText.slice(0, next(900) + 1), locale: 'fr-BE' } : null,
        photos: Array.from({ length: [0, 1, 1, 2, 3, 7][next(6)] ?? 0 }, (_, n) =>
          photo(
            1_000 * (at + 1) + n,
            ...((next(2) ? [3_000, 4_000] : [4_000, 3_000]) as [number, number]),
          ),
        ),
      }),
    ),
  };
}

describe('a layout', () => {
  it('is the same for the same content, template and specification', () => {
    expect(JSON.stringify(compose(familyOf(7)))).toBe(JSON.stringify(compose(familyOf(7))));
    expect(compose(familyOf(7))).not.toEqual(compose(familyOf(8)));
  });

  it('keeps every word, every photo and tidy pages, whatever a family sends', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const change = familyOf(seed);
      for (const publicationType of ['gazette', 'yearbook'] as const) {
        const input = content({ ...change, publicationType });
        const layout = composeLayout(input, publicationType === 'gazette' ? a4 : square);
        expect(layoutSnapshotSchema.parse(layout)).toEqual(layout);
        expectTidy(layout);
        expect(layout.pages.length % layout.spec.pageMultiple).toBe(0);
        for (const { id, text, photos, original } of input.messages) {
          expect(textOf(layout, id)).toBe(text);
          if (original) expect(textOf(layout, id, ['original'])).toBe(original.text.trim());
          const placed = cardsOf(layout).filter(({ messageId }) => messageId === id);
          for (const { mediaId, w, h } of placed.flatMap((card) => card.photos)) {
            const { width = 0, height = 1 } =
              photos.find((photo) => photo.mediaId === mediaId) ?? {};
            expect(w / h, 'the shape of the photo').toBeCloseTo(width / height, 3);
          }
          expect(placed.flatMap((card) => card.photos.map(({ mediaId }) => mediaId))).toEqual(
            photos.map(({ mediaId }) => mediaId),
          );
        }
        expect(inspectLayout(layout, input).filter(({ severity }) => severity === 'error')).toEqual(
          [],
        );
      }
    }
  }, 30_000);

  it('numbers the pages and opens with the first photo', () => {
    const layout = compose({
      messages: [message(1), message(2, { photos: [photo(20)] }), message(3)],
    });
    expect(layout.pages.map(({ number, kind }) => [number, kind])).toEqual([
      [1, 'front'],
      [2, 'colophon'],
    ]);
    expect(cardsOf(layout).map(({ messageId }) => messageId)).toEqual([2, 1, 3].map(idOf));
    expect(layout.words).toMatchObject({ title: 'Voor Oma Jeanne', period: 'Januari 2027' });
  });

  it('follows the suggestions that were accepted', () => {
    const input = content({
      choices: {
        template: 'photo_first',
        pages: [[1, 2].map(idOf), [3].map(idOf), [4].map(idOf)],
        headline: { messageId: idOf(2), text: 'De parasol is verder geraakt' },
        crops: [{ mediaId: idOf(102), focusX: 0.2, focusY: 0.9 }],
        arrangements: [],
      },
    });
    const layout = composeLayout(input, a4);
    const ids = layout.pages.map(({ cards }) => cards.map(({ messageId }) => messageId));
    expect(ids).toEqual([[2, 1].map(idOf), [idOf(3)], [idOf(4)], []]);
    const [opening] = cardsOf(layout);
    expect(opening?.lines[0]).toMatchObject({ style: 'headline' });
    // Only a design that cuts photos asks which part of it stays.
    const before = composeLayout(input, a4, templateFor('gazette', 'kiosk', 4));
    expect(cardsOf(before)[0]?.photos[0]).toMatchObject({ focusX: 0.2, focusY: 0.9 });
  });

  it('gives photos more room when photos come first', () => {
    const area = (template: ContentSnapshot['choices']['template']) =>
      compose({
        messages: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => message(n, { photos: [photo(50 + n)] })),
        choices: { template, pages: null, headline: null, crops: [], arrangements: [] },
      }).pages.length;
    expect(area('photo_first')).toBeGreaterThanOrEqual(area('text_first'));
  });

  it('prints the original next to a translation and marks its language', () => {
    const layout = compose({
      locale: 'fr-BE',
      messages: [
        message(1, {
          text: 'Arrivé à Ostende ! Vent de face.',
          textLocale: 'fr-BE',
          original: { text: 'Oostende gehaald.', locale: 'nl-BE' },
        }),
      ],
    });
    const lines = cardsOf(layout)[0]?.lines ?? [];
    expect(lines.find(({ style }) => style === 'original')).toMatchObject({ lang: 'nl-BE' });
    expect(lines[0]?.lang).toBeUndefined();
    expect(lines.map(({ text }) => text).join(' ')).toContain('Ostende\u202F!');
    expect(lines.some(({ text }) => text === 'Karim, 14 janvier')).toBe(true);
    expect(layout.words.title).toBe('Pour Oma Jeanne');
  });
});

describe('the darkroom', () => {
  const composeBefore = (change: Partial<ContentSnapshot>) =>
    composeLayout(content(change), a4, templateFor('gazette', 'kiosk', 4));
  const many = (photos: (at: number) => number) =>
    Array.from({ length: 14 }, (_, at) =>
      message(at + 1, {
        photos: Array.from({ length: photos(at) }, (_, n) => photo(100 * (at + 1) + n)),
      }),
    );
  const kinds = (layout: LayoutSnapshot) => layout.pages.map(({ kind }) => kind);

  it('takes the first page after the front on which every message has a photo', () => {
    const layout = composeBefore({ messages: many(() => 1) });
    expect(kinds(layout).slice(0, 2)).toEqual(['front', 'darkroom']);
    expect(kinds(layout).filter((kind) => kind === 'darkroom')).toHaveLength(1);
    expect(layout.words.darkroom).toEqual({
      title: 'Vers ontwikkeld',
      from: 'Uit de donkere kamer van Familie Peeters',
    });
    expect(layout.template).toEqual({ name: 'kiosk', version: 4 });
    for (const { y } of layout.pages[1]?.cards ?? []) expect(y).toBeGreaterThanOrEqual(53);
    expectTidy(layout);
  });

  it('is not there when words hang between the photos', () => {
    const layout = composeBefore({ messages: many((at) => at % 2) });
    expect(kinds(layout)).not.toContain('darkroom');
    expect(layout.words.darkroom).toBeUndefined();
  });

  it('changes nothing about an edition of before, or about which message is on which page', () => {
    const input = content({ messages: many(() => 1) });
    const before = composeLayout(input, a4, templateFor('gazette', 'kiosk', 1));
    expect(before.template.version).toBe(1);
    expect(kinds(before)).not.toContain('darkroom');
    const onPages = (layout: LayoutSnapshot) =>
      layout.pages.map(({ cards }) => cards.map(({ messageId }) => messageId));
    expect(onPages(composeBefore(input))).toEqual(onPages(before));
  });
});

describe('the birthdays', () => {
  const noor = { name: 'Noor', date: '2027-02-11', age: 6 };
  const lotte = { name: 'Lotte', date: '2027-01-05', age: 34 };
  const jeanne = { name: 'oma jeanne', date: '2027-02-19', age: null };
  const pagesOf = (layout: LayoutSnapshot) =>
    layout.pages.filter(({ kind }) => kind === 'birthdays');

  it('stand before the last page, with the large cake for who comes next', () => {
    const layout = compose({ birthdays: [lotte, noor, jeanne] });
    expect(layoutSnapshotSchema.parse(layout)).toEqual(layout);
    expect(layout.pages.map(({ kind }) => kind)).toEqual([
      'front',
      'wall',
      'birthdays',
      'belfry',
      'notes',
      'colophon',
    ]);
    expect(layout.words.birthdays).toEqual({
      title: 'Taart in januari en februari',
      from: '3 keer feest bij Familie Peeters',
    });
    expect(pagesOf(layout)[0]?.birthdays).toEqual({
      first: { title: 'Noor wordt 6', when: 'Donderdag 11 februari', candles: 6 },
      others: [
        { title: 'Lotte werd 34', when: 'Dinsdag 5 januari', candles: 8 },
        {
          title: 'oma jeanne is jarig',
          when: 'Vrijdag 19 februari. Dat ben jij!',
          candles: 6,
        },
      ],
    });
  });

  it('speak the language of the edition', () => {
    const title = (locale: string) => {
      const layout = compose({ locale, birthdays: [noor] });
      return [layout.words.birthdays?.title, pagesOf(layout)[0]?.birthdays?.first?.title];
    };
    expect(title('fr-BE')).toEqual(['Du gâteau en février', 'Noor aura 6 ans']);
    expect(title('de-BE')).toEqual(['Kuchen im Februar', 'Noor wird 6']);
    expect(title('en-GB')).toEqual(['Cake in February', 'Noor turns 6']);
  });

  it('all find a place, on more pages when a family is large', () => {
    const birthdays = Array.from({ length: 40 }, (_, at) => ({ ...noor, name: `Neef ${at}` }));
    const pages = pagesOf(compose({ birthdays }));
    const placed = pages.flatMap(({ birthdays: page }) => [
      ...(page?.first ? [page.first] : []),
      ...(page?.others ?? []),
    ]);
    expect(pages).toHaveLength(3);
    expect(new Set(placed.map(({ title }) => title)).size).toBe(40);
  });

  it('have no page without birthdays, in an edition of before or in a yearbook', () => {
    expect(pagesOf(compose())).toEqual([]);
    const input = content({ birthdays: [noor] });
    expect(pagesOf(composeLayout(input, a4, templateFor('gazette', 'kiosk', 2)))).toEqual([]);
    const yearbook = content({ birthdays: [noor], publicationType: 'yearbook' });
    expect(pagesOf(composeLayout(yearbook, square))).toEqual([]);
  });

  it('warn about a name that no font can print', () => {
    const input = content({ birthdays: [{ ...noor, name: '诺尔' }] });
    expect(inspectLayout(composeLayout(input, a4), input)).toContainEqual(
      expect.objectContaining({ code: 'unsupported_characters', messageId: null }),
    );
  });
});

describe('the belfry', () => {
  const on = (name: string, date: string, age: number | null = 6) => ({ name, date, age });
  const birthdays = [
    on('Lotte', '2027-01-05', 34),
    on('Noor', '2027-02-11'),
    on('Bram', '2027-02-22', null),
    on('Wout', '2027-02-23'),
  ];
  const bellsOf = (layout: LayoutSnapshot) =>
    layout.pages.flatMap(({ kind, bells }) => (kind === 'belfry' ? (bells ?? []) : []));

  it('rings for the next birthdays and for the gazette that closes, in order', () => {
    const layout = compose({ birthdays, nextClosing: '2027-02-15' });
    expect(layoutSnapshotSchema.parse(layout)).toEqual(layout);
    expect(bellsOf(layout)).toEqual([
      { when: '11 februari', title: 'Noor wordt 6' },
      { when: '15 februari', title: 'De volgende krant sluit' },
      { when: '22 februari', title: 'Bram is jarig' },
    ]);
    expect(bellsOf(compose({ birthdays }))).toHaveLength(3);
    const kinds = layout.pages.map(({ kind }) => kind);
    expect(kinds.indexOf('belfry')).toBe(kinds.indexOf('birthdays') + 1);
    expect(kinds.at(-1)).toBe('colophon');
    expect(kinds.length % 2).toBe(0);
  });

  it('has no page when nothing is coming, in an edition of before or in a yearbook', () => {
    expect(bellsOf(compose({ birthdays: birthdays.slice(0, 1) }))).toEqual([]);
    expect(compose().words.belfry).toBeUndefined();
    const input = content({ birthdays, nextClosing: '2027-02-28' });
    const before = composeLayout(input, a4, templateFor('gazette', 'kiosk', 5));
    const yearbook = composeLayout({ ...input, publicationType: 'yearbook' }, square);
    for (const layout of [before, yearbook]) {
      expect(layout.pages.map(({ kind }) => kind)).not.toContain('belfry');
    }
  });
});

describe('the colophon', () => {
  const publisher = { name: 'Krant BV', address: 'Dorp 1, 9000 Gent', phone: null, email: null };
  const colophon = (change: Partial<ContentSnapshot> = {}) => compose(change).words.colophon;

  it('is the last page, and tells who wrote the gazette and for whom', () => {
    const names = ['Lotte', 'Bram', 'Lotte', 'Noor'];
    const layout = compose({
      messages: names.map((authorName, at) => message(at + 1, { authorName })),
    });
    expect(layoutSnapshotSchema.parse(layout)).toEqual(layout);
    expect(layout.pages.at(-1)?.kind).toBe('colophon');
    expect(layout.words.colophon?.makers.rows).toEqual([
      { label: 'Geschreven door', text: 'Lotte, Bram en Noor' },
      { label: 'Gemaakt voor', text: 'Oma Jeanne' },
    ]);
  });

  it('counts who no longer fits', () => {
    const messages = Array.from({ length: 30 }, (_, at) =>
      message(at + 1, { authorName: `Nicht ${at + 1}` }),
    );
    const text = colophon({ messages })?.makers.rows[0]?.text;
    expect(text).toMatch(/^Nicht 1, .*, Nicht \d+ en nog \d+ anderen$/);
    const [shown, rest] = [text?.match(/Nicht/g)?.length, text?.match(/nog (\d+)/)?.[1]];
    expect(Number(shown) + Number(rest)).toBe(30);
  });

  it('prints only the ways to reach us that we know', () => {
    expect(colophon()).toMatchObject({
      publisher: null,
      contact: { phone: null, text: expect.stringContaining('Je familie helpt') },
    });
    expect(colophon({ publisher })).toMatchObject({
      publisher: { name: 'Krant BV', address: 'Dorp 1, 9000 Gent' },
      contact: { phone: null, text: 'Schrijf naar het adres hieronder.' },
    });
    const all = { ...publisher, phone: '09 000 00 00', email: 'hallo@krant.test' };
    expect(colophon({ publisher: all })?.contact).toMatchObject({
      phone: '09 000 00 00',
      text: 'Of mail naar hallo@krant.test. Of schrijf naar het adres hieronder.',
    });
  });

  it('is not in a yearbook or an edition of before', () => {
    const input = content({ publisher });
    for (const layout of [
      composeLayout(input, a4, templateFor('gazette', 'kiosk', 3)),
      composeLayout(content({ publicationType: 'yearbook' }), square),
    ]) {
      expect(layout.words.colophon).toBeUndefined();
      expect(layout.pages.map(({ kind }) => kind)).not.toContain('colophon');
    }
  });
});

describe('a yearbook', () => {
  const year = {
    publicationType: 'yearbook' as const,
    periodStart: '2026-01-01',
    periodEnd: '2026-12-31',
    messages: Array.from({ length: 24 }, (_, at) =>
      message(at + 1, {
        date: `2026-${String(Math.floor(at / 2) + 1).padStart(2, '0')}-05`,
        messageType: at % 2 ? 'pet' : 'birthday',
        photos: [photo(200 + at)],
      }),
    ),
  };
  const layout = composeLayout(content(year), square);

  it('has a cover, and contents that point to the right pages', () => {
    const [cover, contents] = layout.pages;
    expect(cover).toMatchObject({ kind: 'cover', number: 1 });
    expect(cover?.photos.length).toBeGreaterThan(0);
    expect(layout.words.period).toBe('2026');
    expect(contents?.entries).toHaveLength(12);
    for (const { title, headline, page } of contents?.entries ?? []) {
      expect(layout.pages[page - 1]).toMatchObject({ number: page, chapter: { title, headline } });
    }
    expect(contents?.entries[0]).toMatchObject({ title: 'Januari', headline: 'Bericht 1' });
  });

  it('can follow topics instead of months', () => {
    const byTopic = composeLayout(content({ ...year, grouping: 'topic' }), square);
    expect(byTopic.pages[1]?.entries.map(({ title }) => title)).toEqual([
      'Verjaardagen',
      'Huisdieren',
    ]);
  });
});

describe('a wall of photos', () => {
  const shapes = [
    [4_000, 3_000],
    [3_000, 4_000],
    [3_000, 3_000],
    [6_000, 2_200],
  ] as const;
  const messages = Array.from({ length: 23 }, (_, at) =>
    message(at + 1, {
      text: at % 8 === 7 ? longText.slice(0, 600).trim() : `Bericht ${at}. Flip wacht op jou.`,
      photos: at % 5 === 4 ? [] : [photo(100 + at, ...(shapes[at % 4] ?? [1, 1]))],
    }),
  );
  const input = content({ messages });
  const layout = composeLayout(input, a4);
  const choose = (number: number, arrangement: Arrangement) => {
    const cards = layout.pages[number - 1]?.cards ?? [];
    const choice = {
      messageIds: cards.map(({ messageId }) => messageId),
      part: cards[0]?.part ?? 0,
      arrangement,
    };
    const choices = { ...input.choices, arrangements: [choice] };
    return composeLayout({ ...input, choices }, a4);
  };

  it('picks an arrangement for every page, and says which others fit', () => {
    const hangings = layout.pages.flatMap(({ hanging }) => hanging ?? []);
    expect(layout.template).toEqual({ name: 'kiosk', version: 6 });
    expect(new Set(hangings.map(({ arrangement }) => arrangement)).size).toBeGreaterThan(2);
    expect(hangings.some(({ options }) => options.length > 2)).toBe(true);
    for (const { arrangement, automatic, options } of hangings) {
      expect(arrangement).toBe(automatic);
      expect(options).toContain(arrangement);
    }
    expect(layout.pages.map(({ kind }) => kind)).not.toContain('darkroom');
  });

  it('changes only the page that a person arranges, and shows beforehand how', () => {
    let changed = 0;
    for (const { number, hanging } of layout.pages) {
      for (const option of hanging?.options ?? []) {
        const after = choose(number, option);
        expectTidy(after);
        expect(after.pages[number - 1]).toEqual(rearrangePage(layout, input, number, option));
        expect(after.pages.filter((page) => page.number !== number)).toEqual(
          layout.pages.filter((page) => page.number !== number),
        );
        if (option !== hanging?.automatic) changed += 1;
        expect(after.pages[number - 1]?.hanging).toMatchObject({
          arrangement: option,
          automatic: hanging?.automatic,
        });
      }
    }
    expect(changed).toBeGreaterThan(3);
  });

  it('forgets a choice for a page that is no longer the same', () => {
    const arrangements = [{ messageIds: [idOf(2)], part: 0, arrangement: 'down' as const }];
    const choices = { ...input.choices, arrangements };
    expect(composeLayout({ ...input, choices }, a4)).toEqual(layout);
  });

  it('offers nothing for a page without messages, or in a design that cuts photos', () => {
    expect(rearrangePage(layout, input, layout.pages.length, 'wall')).toBeUndefined();
    const before = composeLayout(input, a4, templateFor('gazette', 'kiosk', 4));
    expect(rearrangePage(before, input, 2, 'wall')).toBeUndefined();
  });

  it('shows even a panorama whole, with more white around it', () => {
    const wide = compose({ messages: [message(1, { photos: [photo(1, 12_000, 1_500)] })] });
    const [placed] = cardsOf(wide).flatMap(({ photos }) => photos);
    expect((placed?.w ?? 0) / (placed?.h ?? 1)).toBeCloseTo(8, 1);
    expect((placed?.frame?.w ?? 0) / (placed?.frame?.h ?? 1)).toBeLessThan(3.5);
  });
});
