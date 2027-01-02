import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';

import { fits, login, mailedText, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

test('from the landing page to a family, out, and back in', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Begin jullie krant' }).click();
  await expect(page).toHaveURL('/account-maken');

  const email = await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await expect(page).toHaveURL('/families');
  await expect(page.getByRole('heading', { name: 'Familie Peeters' })).toBeVisible();
  await expect(page.getByText('Jij beheert de krant')).toBeVisible();

  await page.getByRole('button', { name: 'Uitloggen' }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/families');
  await expect(page).toHaveURL('/inloggen');

  await login(page, email);
  await expect(page.getByRole('heading', { name: 'Familie Peeters' })).toBeVisible();
});

test('a form says what to change and keeps what was typed', async ({ page }) => {
  await page.goto('/account-maken');
  await page.getByLabel('Van').fill('Lotte');
  await page.getByLabel('E-mailadres').fill('lotte');
  await page.getByLabel(/^Wachtwoord/).fill('kort');
  await page.getByRole('button', { name: 'Post mijn kaart' }).click();
  await expect(page.getByText('Vul een geldig e-mailadres in')).toBeVisible();
  await expect(page.getByText('Kies een wachtwoord van 12')).toBeVisible();
  await expect(page.getByLabel('Van')).toHaveValue('Lotte');
  await expect(page.getByLabel('E-mailadres')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel(/^Wachtwoord/)).toHaveValue('');
});

test('a wrong password is refused in plain words', async ({ page }) => {
  await login(page, `${randomUUID()}@voorbeeld.be`);
  await expect(page.getByText('horen niet bij elkaar')).toBeVisible();
  await expect(page).toHaveURL('/inloggen');
});

test('an expired access cookie is renewed without noticing', async ({ page, context }) => {
  await register(page);
  const before = (await context.cookies()).find(({ name }) => name === 'fg_refresh')?.value;
  await context.clearCookies({ name: 'fg_access' });
  await page.goto('/families');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jouw brievenbussen');
  const after = await context.cookies();
  expect(after.find(({ name }) => name === 'fg_refresh')?.value).not.toBe(before);
  // Scripts in the page can never read the session.
  const session = after.filter(({ name }) => name !== 'fg_cookies');
  expect(session).toHaveLength(2);
  for (const cookie of session) expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
});

test('one person never sees the letterbox of another', async ({ browser, page }) => {
  await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Geheim');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await expect(page).toHaveURL('/families');

  const other = await browser.newPage({ extraHTTPHeaders: newAddress() });
  await register(other);
  await other.goto('/families');
  await expect(other.getByText('Er hangt nog geen bus')).toBeVisible();
  await expect(other.getByText('Familie Geheim')).toHaveCount(0);
  await other.close();
});

const mailed = async (page: Page, email: string, path: string) => {
  const link = new RegExp(`/${path}#\\S+`);
  await expect.poll(() => mailedText(page, email)).toMatch(link);
  return link.exec(await mailedText(page, email))?.[0] ?? '';
};

test('a forgotten password: one link, once, and the old one no longer works', async ({ page }) => {
  const email = await register(page);
  await page.context().clearCookies({ name: /fg_(access|refresh)/ });
  await page.goto('/inloggen');
  await page.getByRole('link', { name: 'Wachtwoord vergeten?' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sleutel kwijt?');
  await fits(page);
  await page.getByLabel('E-mailadres').fill('geen adres');
  await page.getByRole('button', { name: 'Stuur me een link' }).click();
  await expect(page.getByText('Vul een geldig e-mailadres in')).toBeVisible();
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByRole('button', { name: 'Stuur me een link' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kijk in je bus');
  await fits(page);

  const path = await mailed(page, email, 'wachtwoord/nieuw');
  const renew = async (secret: string) => {
    await page.goto('/inloggen');
    await page.goto(path);
    await page.getByLabel(/^Nieuw wachtwoord/).fill(secret);
    await page.getByRole('button', { name: 'Bewaar mijn wachtwoord' }).click();
  };
  await renew('kort');
  await expect(page.getByText('Kies een wachtwoord van 12')).toBeVisible();
  await fits(page);
  await renew('een-heel-nieuwe-sleutel');
  await expect(page.getByText('Je nieuwe wachtwoord is bewaard.')).toBeVisible();
  await login(page, email);
  await expect(page.getByText('horen niet bij elkaar')).toBeVisible();
  await login(page, email, 'een-heel-nieuwe-sleutel');
  await expect(page).toHaveURL('/families');
  await renew('nog-een-andere-sleutel');
  await expect(page.getByText('Deze link werkt niet meer.')).toBeVisible();
});

test('an address is confirmed with the link in the mail', async ({ page }) => {
  const email = await register(page);
  await page.goto('/families');
  const question = page.getByRole('heading', { name: 'Klopt je e-mailadres?' });
  await expect(question).toBeVisible();
  await fits(page);
  await page.goto('/bevestigen');
  await page.getByRole('button', { name: 'Ja, dit is mijn adres' }).click();
  await expect(page.getByText('Deze link werkt niet meer.')).toBeVisible();
  await page.goto('/families');
  await page.goto(await mailed(page, email, 'bevestigen'));
  await fits(page);
  await page.getByRole('button', { name: 'Ja, dit is mijn adres' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Goed aangekomen');
  await page.getByRole('link', { name: 'Naar mijn brievenbussen' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jouw brievenbussen');
  await expect(question).toHaveCount(0);
});

test('the account pages fit small screens and have no detectable accessibility problems', async ({
  page,
}) => {
  await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Vandenbroucke-Van den Abeele');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await expect(page).toHaveURL('/families');
  for (const path of ['/account-maken', '/inloggen', '/families/nieuw', '/families']) {
    await page.goto(path);
    await fits(page);
  }
});
