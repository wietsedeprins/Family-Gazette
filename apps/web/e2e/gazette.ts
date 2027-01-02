import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { password, register } from './visitor';

const api = 'http://localhost:3001/api/v1';

type Send = (path: string, data?: object) => Promise<object>;

/** Pays for the largest plan, at the pretended payment company. */
async function subscribe(send: Send, family: string) {
  const wish = { planCode: 'hele-familie', interval: 'month' };
  const { paymentId } = (await send(`${family}/subscription`, wish)) as { paymentId: string };
  await send(`/mock-payments/mock_${paymentId}`, { outcome: 'paid' });
}

/** A family with a grandmother, and what Lotte hung on the line today. */
export async function setUp(page: Page, bodies: string[], address?: object) {
  const email = await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await page.getByRole('link', { name: 'Familie Peeters' }).click();
  await expect(page).toHaveURL(/\/families\/[0-9a-f-]{36}$/);
  const family = new URL(page.url()).pathname;
  const login = await page.request.post(`${api}/auth/login`, { data: { email, password } });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const send = async (path: string, data?: object) => {
    const headers = {
      authorization: `Bearer ${accessToken}`,
      'idempotency-key': randomUUID(),
    };
    const response = await page.request.post(`${api}${path}`, { headers, ...(data && { data }) });
    expect(response.ok(), path).toBe(true);
    return (await response.json()) as { id: string };
  };
  await subscribe(send, family);
  const recipient = await send(`${family}/recipients`, {
    displayName: 'Oma Jeanne',
    locale: 'nl-BE',
    deliveryMode: address ? 'print' : 'digital',
    ...(address && { address }),
  });
  const messages: string[] = [];
  for (const body of bodies) {
    const { id } = await send(`${family}/messages`, { body });
    await send(`/messages/${id}/submit`);
    messages.push(id);
  }
  return { family, messages, send, kiosk: `${family}/kiosk?voor=${recipient.id}` };
}

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
export const link = (page: Page, name: string | RegExp) => page.getByRole('link', { name });
export const pages = (page: Page) => page.getByRole('region', { name: 'De bladzijden' });
/** Drawing takes a browser of its own, and the tests next to this one use the computer too. */
export const drawn = { timeout: 45_000 };

export async function makeGazette(page: Page, kiosk: string) {
  await page.goto(kiosk);
  await link(page, 'Nieuwe krant').click();
  await page.getByLabel('Titel, als je wil').fill('De Gazet van oma');
  await button(page, 'Maak de krant op').click();
  await expect(button(page, 'Keur de krant goed')).toBeVisible(drawn);
}
