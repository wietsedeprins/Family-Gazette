import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page } from '@playwright/test';

const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';
export const password = 'een-lang-wachtwoord';

// Every test is a visitor of its own, so the tests do not use up each other's rate limits.
export function newAddress() {
  const part = () => Math.floor(Math.random() * 256);
  return { 'x-forwarded-for': `10.${part()}.${part()}.${part()}` };
}

export async function register(page: Page, name = 'Lotte Peeters'): Promise<string> {
  const email = `${randomUUID()}@voorbeeld.be`;
  await page.goto('/account-maken');
  await page.getByLabel('Van').fill(name);
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel(/^Wachtwoord/).fill(password);
  await page.getByRole('button', { name: 'Post mijn kaart' }).click();
  await expect(page).toHaveURL('/families/nieuw');
  return email;
}

export async function login(page: Page, email: string, secret = password) {
  await page.goto('/inloggen');
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel('Wachtwoord').fill(secret);
  await page.getByRole('button', { name: 'Open mijn post' }).click();
}

/** Nothing runs off the page on a phone, a tablet or a desk, and axe finds nothing to improve. */
export async function fits(page: Page) {
  const path = new URL(page.url()).pathname;
  for (const width of [320, 800, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} at ${width}px`).toBe(0);
  }
  // After a link the title can come a moment later than the page. Without one this still fails.
  await expect(page, path).toHaveTitle(/\S/);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations, path).toEqual([]);
}

/** The newest mail to this address, if need be with these words in it, or nothing when there is none yet. */
export async function mailedText(page: Page, email: string, words = ''): Promise<string> {
  const query = encodeURIComponent(`to:${email}${words && ` "${words}"`}`);
  const search = await page.request.get(`${mailpit}/api/v1/search?query=${query}`);
  const { messages } = (await search.json()) as { messages: { ID: string }[] };
  if (!messages[0]) return '';
  const message = await page.request.get(`${mailpit}/api/v1/message/${messages[0].ID}`);
  return ((await message.json()) as { Text: string }).Text;
}

/** The newest link that was mailed to this address, as a path on the website. */
export const mailedLink = async (page: Page, email: string): Promise<string> =>
  (await mailedText(page, email)).match(/\/uitnodiging\/\S+/)?.[0] ?? '';

/** Someone else, with a role in the family, in a browser of their own. */
export async function join(
  page: Page,
  browser: Browser,
  family: string,
  role: string,
  name?: string,
): Promise<Page> {
  const guest = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  const email = await register(guest, name);
  await page.goto(`${family}/uitnodigen`);
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel(role).check();
  await page.getByRole('button', { name: 'Verstuur de uitnodiging' }).click();
  await expect(page.getByRole('status')).toHaveText('De uitnodiging is onderweg.');
  await guest.goto(await mailedLink(page, email));
  await guest.getByRole('button', { name: /^Ik / }).click();
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText(/De straat van/);
  return guest;
}
