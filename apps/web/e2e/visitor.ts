import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const password = 'een-lang-wachtwoord';

// Every test is a visitor of its own, so the tests do not use up each other's rate limits.
export function newAddress() {
  const part = () => Math.floor(Math.random() * 256);
  return { 'x-forwarded-for': `10.${part()}.${part()}.${part()}` };
}

export async function register(page: Page): Promise<string> {
  const email = `${randomUUID()}@voorbeeld.be`;
  await page.goto('/account-maken');
  await page.getByLabel('Van').fill('Lotte Peeters');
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
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations, path).toEqual([]);
}
