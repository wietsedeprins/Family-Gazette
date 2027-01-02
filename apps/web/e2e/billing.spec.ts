import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { button, link } from './gazette';
import { fits, join, mailedText, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const payments = (page: Page) =>
  page.getByRole('list', { name: 'Betalingen' }).getByRole('listitem');
/** The page looks again by itself. */
const soon = { timeout: 25_000 };

/** A new family, which has no plan yet. */
async function hangBox(page: Page): Promise<string> {
  await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
  await button(page, 'Hang de bus op').click();
  await link(page, 'Familie Peeters').click();
  await expect(title(page)).toHaveText('De straat van Familie Peeters');
  return new URL(page.url()).pathname;
}

test('a plan: chosen, refused, paid, made larger and stopped', async ({ page, browser }) => {
  test.slow();
  await register(page);
  const family = await hangBox(page);
  await link(page, 'Jullie abonnement').click();
  await expect(title(page)).toHaveText('Een klein begin');
  await expect(page.getByText('0 van 20')).toBeVisible();
  await fits(page);

  await link(page, 'Kies een abonnement').click();
  await expect(title(page)).toHaveText('Laat het nieuws groeien');
  await link(page, 'Per jaar, twee maanden gratis').click();
  await expect(page.getByText(/^Je betaalt nu €\s129,50\.$/)).toBeVisible();
  await fits(page);
  await link(page, 'Per maand').click();
  await expect(page.getByText(/^Je betaalt nu €\s12,95\.$/)).toBeVisible();

  // Who gives up has paid nothing, and can try again.
  await button(page, 'Neem Op papier').click();
  await expect(title(page)).toHaveText('Proefbetaling');
  await fits(page);
  await button(page, 'Annuleer').click();
  await expect(title(page)).toHaveText('Niets geplant', soon);
  await link(page, 'Probeer het opnieuw').click();
  await button(page, 'Neem Op papier').click();
  await button(page, 'Betaal').first().click();
  await expect(title(page)).toHaveText('Het is geplant', soon);
  await fits(page);

  await link(page, 'Naar jullie abonnement').click();
  await expect(title(page)).toHaveText('Op papier');
  await expect(page.getByText(/^Bloeit tot .* daarna €\s12,95 per maand\.$/)).toBeVisible();
  await expect(payments(page)).toHaveCount(2);
  await fits(page);
  await link(page, /^Betaalbewijs van/).click();
  await expect(title(page)).toHaveText('Betaalbewijs');
  await expect(page.getByText(/^Btw 21/)).toBeVisible();
  await fits(page);
  const receipt = page.url();

  // More is for now, with what was paid already taken off. Less is for later.
  await page.goto(`${family}/abonnement/kiezen`);
  await expect(page.getByText('Dit groeit nu bij jullie.')).toBeVisible();
  await button(page, 'Neem Digitaal').click();
  await expect(page.getByText(/Daarna wordt het Digitaal, voor €\s4,95/)).toBeVisible();
  await page.goto(`${family}/abonnement/kiezen`);
  await expect(page.getByText(/Wat jullie al betaalden, is eraf\.$/)).toBeVisible();
  await button(page, 'Neem Hele familie').click();
  await button(page, 'Betaal').first().click();
  await link(page, 'Naar jullie abonnement').click(soon);
  await expect(title(page)).toHaveText('Hele familie', soon);

  // Others in the family see the plan, and nothing about the money.
  const reader = await join(page, browser, family, 'Leest alleen mee');
  await reader.goto(`${family}/abonnement`);
  await expect(title(reader)).toHaveText('Hele familie');
  await expect(reader.getByText('Wie tuiniert')).toBeVisible();
  await expect(reader.getByText('Zet het abonnement stop')).toHaveCount(0);
  await expect(payments(reader)).toHaveCount(0);
  for (const path of [`${family}/abonnement/kiezen`, receipt]) {
    expect((await reader.request.get(path)).status(), path).toBe(404);
  }
  await reader.context().close();
  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  for (const path of [`${family}/abonnement`, receipt]) {
    expect((await stranger.request.get(path)).status(), path).toBe(404);
  }
  await stranger.context().close();

  await page.goto(`${family}/abonnement`);
  await page.getByText('Zet het abonnement stop').click();
  await button(page, 'Ja, zet het stop').click();
  await expect(page.getByText(/^Bloeit nog tot .*, en stopt dan\.$/)).toBeVisible();
  await link(page, 'Kies een ander abonnement').click();
  await button(page, 'Houd Hele familie').click();
  await expect(page.getByText(/daarna €\s24,95 per maand\.$/)).toBeVisible();
});

test('a limit of the plan says what helps', async ({ page }) => {
  await register(page);
  const family = await hangBox(page);
  for (const name of ['Oma Jeanne', 'Opa Marcel']) {
    await page.goto(`${family}/adressen/nieuw`);
    await page.getByLabel(/^Naam in de krant/).fill(name);
    await page.getByLabel('Digitaal').check();
    await page.locator('form button[type=submit]').click();
    if (name === 'Oma Jeanne') await expect(page).toHaveURL(family);
  }
  await expect(page.getByText(/past niet in jullie abonnement/)).toBeVisible();
});

test('a present: given without a family, printed, and unpacked by somebody new', async ({
  page,
  browser,
}) => {
  test.slow();
  await page.goto('/');
  await link(page, 'Geef ze cadeau').click();
  await expect(title(page)).toHaveText('Geef een zakje nieuws');
  await fits(page);
  // The giver comes back here after making an account.
  await button(page, 'Maak een account').click();
  await page.getByLabel('Van').fill('Lotte Peeters');
  await page.getByLabel('E-mailadres').fill(`${randomUUID()}@voorbeeld.be`);
  await page.getByLabel(/^Wachtwoord/).fill('een-lang-wachtwoord');
  await button(page, 'Post mijn kaart').click();
  await expect(page).toHaveURL('/cadeau/geven');
  await expect(page.getByLabel('Van wie komt het?')).toHaveValue('Lotte Peeters');

  await page.getByLabel(/^Jouw woorden erbij/).fill('Zet de koffie maar klaar.');
  await page.getByLabel('6 maanden').check();
  await button(page, /^Betaal €\s77,70$/).click();
  await expect(page.getByText('Vul in voor wie het is, hoogstens 80 tekens.')).toBeVisible();
  await expect(page.getByLabel('6 maanden')).toBeChecked();
  await expect(page.getByLabel(/^Jouw woorden erbij/)).toHaveValue('Zet de koffie maar klaar.');
  await fits(page);
  await page.getByLabel('Voor wie is het?').fill('Oma Jeanne');
  await button(page, /^Betaal €\s77,70$/).click();
  await button(page, 'Betaal').click();
  await link(page, 'Naar het zakje').click(soon);
  await expect(title(page)).toHaveText('Een zakje voor Oma Jeanne');
  await expect(page.getByText(/^Het is nog niet uitgepakt\./)).toBeVisible(soon);
  await fits(page);
  const gift = page.url();

  await link(page, 'Bekijk en print de bon').click();
  await expect(title(page)).toHaveText('Familienieuws');
  await fits(page);
  const code = (await page.getByText(/^(\w{4}-){3}\w{4}$/).innerText()).trim();
  const sheets = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(sheets.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);

  const oma = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  expect((await oma.request.get(gift, { maxRedirects: 0 })).status()).toBe(303);
  await oma.goto('/cadeau');
  await fits(oma);
  await oma.getByLabel('De code op het zakje').fill('AAAA-AAAA-AAAA-AAAA');
  await button(oma, 'Kijk wat erin zit').click();
  await expect(oma.getByText('Deze code kennen we niet.')).toBeVisible();
  // As in the mail: the code behind the `#` opens the packet by itself.
  await oma.goto('about:blank');
  const opened = await oma.goto(`/cadeau#${code}`);
  expect(opened?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(title(oma)).toHaveText('Een zakje van Lotte Peeters');
  await expect(oma).toHaveURL('/cadeau/uitpakken');
  await expect(oma.getByText('Zet de koffie maar klaar.')).toBeVisible();
  await fits(oma);
  await button(oma, 'Maak een account').click();
  await oma.getByLabel('Van').fill('Jeanne Claes');
  await oma.getByLabel('E-mailadres').fill(`${randomUUID()}@voorbeeld.be`);
  await oma.getByLabel(/^Wachtwoord/).fill('een-lang-wachtwoord');
  await button(oma, 'Post mijn kaart').click();
  await link(oma, 'Hang een bus op').click();
  await oma.getByLabel(/Naam op de bus/).fill('Familie Claes');
  await button(oma, 'Hang de bus op').click();
  await oma.getByLabel('Voor welke straat?').selectOption('Familie Claes');
  await fits(oma);
  await button(oma, 'Pak het cadeau uit').click();
  await expect(oma.getByRole('status')).toHaveText('Het zakje is uitgepakt.');
  await expect(title(oma)).toHaveText('Op papier');
  await expect(oma.getByText(/^Een cadeau dat bloeit tot/)).toBeVisible();
  await oma.goto(`/cadeau#${code}`);
  await expect(oma.getByText('Dit zakje is al uitgepakt.')).toBeVisible();
  await oma.context().close();

  await page.goto('/cadeaus');
  await expect(page.getByText(/^Uitgepakt op/)).toBeVisible();
  await fits(page);
  expect((await page.request.get(`${gift}/bon`)).status()).toBe(404);
});

test('a present by mail has a link that opens the packet', async ({ page }) => {
  test.slow();
  await register(page);
  const to = `${randomUUID()}@voorbeeld.be`;
  await page.goto('/cadeau/geven');
  await page.getByLabel('Voor wie is het?').fill('Oma Jeanne');
  await page.getByLabel('Mail hem rechtstreeks').check();
  await page.getByLabel('Naar welk e-mailadres?').fill(to);
  await button(page, /^Betaal/).click();
  await button(page, 'Betaal').click();
  await expect(title(page)).toHaveText('Het is geplant', soon);
  // The worker sends these mails once a minute.
  await expect.poll(() => mailedText(page, to), { timeout: 75_000 }).toMatch(/\/cadeau#/);
  await page.goto(/\/cadeau#\S+/.exec(await mailedText(page, to))?.[0] ?? '');
  await expect(title(page)).toHaveText('Een zakje van Lotte Peeters');
});

test('the prices are for everybody to see', async ({ page }) => {
  await page.goto('/abonnementen');
  await expect(page.getByRole('article')).toHaveCount(3);
  await fits(page);
});
