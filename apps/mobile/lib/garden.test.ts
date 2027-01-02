import { expect, it } from 'vitest';
import type { ApiClient } from './api-client';
import { readGarden, readGiftText } from './garden';

it('asks for the payments only when the person may see them', async () => {
  const asked: string[] = [];
  const api = (canManage: boolean) =>
    ({
      request: async (path: string) => {
        asked.push(path);
        if (path === '/plans') return { ok: true, data: { plans: [{ code: 'a' }, { code: 'b' }] } };
        if (path.includes('/payments')) return { ok: true, data: { items: [] } };
        return { ok: true, data: { canManage, subscription: { planCode: 'b' } } };
      },
    }) as unknown as ApiClient;
  expect(await readGarden(api(false), 'f')).toMatchObject({
    data: { plant: 'sunflower', payments: undefined },
  });
  expect(asked).toEqual(['/families/f/subscription', '/plans']);
  expect(await readGarden(api(true), 'f')).toMatchObject({ data: { payments: [] } });
  expect(asked.at(-1)).toBe('/families/f/payments?limit=6');
});

it('reads a code as people type it, and out of the link in the mail', () => {
  const code = '7KQ4M2XPR9DTH3WC';
  for (const text of [
    '7KQ4-M2XP-R9DT-H3WC',
    ' 7kq4 m2xp r9dt h3wc ',
    'https://familygazette.be/cadeau#7KQ4-M2XP-R9DT-H3WC',
  ]) {
    expect(readGiftText(text)).toBe(code);
  }
  expect(readGiftText('7KQ4-M2XP')).toBeUndefined();
  expect(readGiftText('')).toBeUndefined();
});
