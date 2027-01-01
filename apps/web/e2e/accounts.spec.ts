import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const password = 'een-lang-wachtwoord';

// Every test is a visitor of its own, so the tests do not use up each other's rate limits.
function newAddress() {
  const part = () => Math.floor(Math.random() * 256);
  return { 'x-forwarded-for': `10.${part()}.${part()}.${part()}` };
}
test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

async function register(page: Page): Promise<string> {
  const email = `${randomUUID()}@voorbeeld.be`;
  await page.goto('/account-maken');
  await page.getByLabel('Van').fill('Lotte Peeters');
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel(/^Wachtwoord/).fill(password);
  await page.getByRole('button', { name: 'Post mijn kaart' }).click();
  await expect(page).toHaveURL('/families/nieuw');
  return email;
}

async function login(page: Page, email: string, secret = password) {
  await page.goto('/inloggen');
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel('Wachtwoord').fill(secret);
  await page.getByRole('button', { name: 'Open mijn post' }).click();
}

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
  for (const cookie of after) expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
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

test('the account pages fit small screens and have no detectable accessibility problems', async ({
  page,
}) => {
  await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Vandenbroucke-Van den Abeele');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await expect(page).toHaveURL('/families');
  for (const path of ['/account-maken', '/inloggen', '/families/nieuw', '/families']) {
    await page.goto(path);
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
});
