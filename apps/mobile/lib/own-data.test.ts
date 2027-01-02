import { expect, it } from 'vitest';
import type { ApiClient } from './api-client';
import { readOwnData } from './own-data';

const api = (statusOfSecond: number) =>
  ({
    request: async (path: string) => {
      if (path === '/me/data') return { ok: true, data: { deletionDays: 30 } };
      if (path.startsWith('/families?')) {
        return {
          ok: true,
          data: {
            items: [
              { id: 'a', name: 'A' },
              { id: 'b', name: 'B' },
            ],
          },
        };
      }
      if (path.startsWith('/families/b/')) return { ok: false, status: statusOfSecond };
      return {
        ok: true,
        data: {
          items: [
            { id: '1', startedAt: '2027-01-01T10:00:00Z' },
            { id: '2', startedAt: '2027-01-02T10:00:00Z' },
          ],
        },
      };
    },
  }) as unknown as ApiClient;

it('shows the newest visit first, and skips a family that somebody just left', async () => {
  const result = await readOwnData(api(404));
  expect(result).toMatchObject({
    ok: true,
    data: {
      visits: [
        { id: '2', family: 'A' },
        { id: '1', family: 'A' },
      ],
    },
  });
});

it('never says that nobody looked when it does not know', async () => {
  expect(await readOwnData(api(500))).toMatchObject({ ok: false, status: 500 });
});
