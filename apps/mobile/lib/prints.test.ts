import { idempotencyKeySchema, type PrintOrder } from '@fgos/contracts';
import { expect, it } from 'vitest';
import type { ApiClient } from './api-client';
import { newOrderKey, orderToShow, readPlatform } from './prints';

const order = (id: string, status: PrintOrder['status']) => ({ id, status }) as PrintOrder;

it('gives every form a key that the server accepts', () => {
  const keys = Array.from({ length: 200 }, newOrderKey);
  expect(new Set(keys).size).toBe(200);
  for (const key of keys) expect(idempotencyKeySchema.safeParse(key).success).toBe(true);
});

it('shows the order that was asked for, and else the newest that goes on', () => {
  const orders = [order('a', 'cancelled'), order('b', 'printing'), order('c', 'delivered')];
  expect(orderToShow(orders, 'c')?.id).toBe('c');
  expect(orderToShow(orders, undefined)?.id).toBe('b');
  expect(orderToShow([order('a', 'cancelled')], 'weg')?.id).toBe('a');
  expect(orderToShow([], undefined)).toBeUndefined();
});

it('asks for the addresses and the plan only when the person may order', async () => {
  const asked: string[] = [];
  const api = (canPrint: boolean) =>
    ({
      request: async (path: string) => {
        asked.push(path);
        if (path.endsWith('/print-options')) return { ok: true, data: { recipients: [] } };
        return { ok: true, data: path.startsWith('/families') ? { items: [] } : { canPrint } };
      },
    }) as unknown as ApiClient;
  await readPlatform(api(false), 'f', 'e');
  expect(asked).toEqual(['/editions/e', '/families/f/print-orders?editionId=e&limit=50']);
  await readPlatform(api(true), 'f', 'e');
  expect(asked.slice(-2)).toEqual(['/editions/e/print-options', '/families/f/subscription']);
});
