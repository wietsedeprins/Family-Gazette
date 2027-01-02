import { expect, it } from 'vitest';
import type { ApiClient } from './api-client';
import { readBirthdays, readCalendar } from './calendar';

const familyId = '4c5c8218-e6d1-4107-b303-b59fdc0ba050';
const answers = (give: (path: string) => unknown) => {
  const asked: string[] = [];
  const client = {
    request: (path: string) => {
      asked.push(path);
      return Promise.resolve(give(path));
    },
  } as unknown as Pick<ApiClient, 'request'>;
  return { client, asked };
};

it('reads on until the calendar is complete', async () => {
  const { client, asked } = answers((path) => ({
    ok: true,
    data: path.includes('cursor=a%2Fb')
      ? { items: [{ id: '2' }], nextCursor: null }
      : { items: [{ id: '1' }], nextCursor: 'a/b' },
  }));
  expect(await readBirthdays(client, familyId)).toEqual({
    ok: true,
    data: [{ id: '1' }, { id: '2' }],
  });
  expect(asked).toHaveLength(2);
});

it('shows nothing of a family that is not yours', async () => {
  const { client } = answers(() => ({ ok: false, status: 404 }));
  expect(await readCalendar(client, familyId)).toEqual({ ok: false, status: 404 });
});
