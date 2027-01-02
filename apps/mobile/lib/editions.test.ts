import { afterEach, expect, it, vi } from 'vitest';
import { ApiClient } from './api-client';
import { readPages, readReceiver } from './editions';

const store = {
  load: () => Promise.resolve(null),
  save: () => Promise.resolve(),
  clear: () => Promise.resolve(),
};
const client = () => new ApiClient('http://api.local', store, () => undefined);

/** Answers by the end of the path, and remembers what was asked. */
function answer(answers: Record<string, unknown>) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', (input: string) => {
    asked.push(input.replace('http://api.local/api/v1', ''));
    const found = Object.entries(answers).find(([path]) => input.endsWith(path))?.[1];
    return Promise.resolve(
      typeof found === 'number'
        ? new Response('{}', { status: found })
        : Response.json(found ?? {}, { status: found ? 200 : 500 }),
    );
  });
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

const id = '0b6f7c1e-4a63-4b7e-9a53-0d4f5f0d7a11';
const sheets = { url: 'http://s/a.pdf', pages: [{ number: 1, url: 'http://s/1.jpg' }] };
const proof = { ...sheets, pages: sheets.pages.map((page) => ({ ...page, canArrange: true })) };
const articles = [
  { id, authorName: 'Karim', date: '2027-01-14', text: 'Oostende gehaald.', locale: 'nl-BE' },
];
const digital = { ...sheets, pageCount: 1, sizeBytes: 9, checksumSha256: 'ab', articles };

it('looks in the care home only when nobody in the street has this id', async () => {
  const asked = answer({ [`/recipients/${id}`]: 404, [`/residents/${id}`]: 403 });
  expect(await readReceiver(client(), 'f', id)).toEqual({ ok: false, status: 403 });
  expect(asked).toEqual([`/recipients/${id}`, `/families/f/residents/${id}`]);

  const failing = answer({ [`/recipients/${id}`]: 500 });
  expect(await readReceiver(client(), 'f', id)).toEqual({ ok: false, status: 500 });
  expect(failing).toHaveLength(1);
});

it('shows the approved pages to the family, and the proof before that', async () => {
  const asked = answer({ '/preview': proof, '/digital': digital });
  expect(await readPages(client(), { id, status: 'review', pageCount: 1 })).toEqual({
    ...proof,
    articles: [],
  });
  expect(await readPages(client(), { id, status: 'rendered', pageCount: 1 })).toEqual({
    ...sheets,
    articles,
  });
  expect(await readPages(client(), { id, status: 'composing', pageCount: null })).toBeUndefined();
  expect(asked).toEqual([`/editions/${id}/preview`, `/editions/${id}/digital`]);
});
