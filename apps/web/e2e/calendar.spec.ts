import { expect, type Page, test } from '@playwright/test';
import { link, setUp } from './gazette';
import { fits, mailedText, newAddress, password, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const withdrawLink = 'Hier de overeenkomst herroepen';
const confirm = (page: Page) => page.getByRole('button', { name: 'Herroeping bevestigen' });

test('withdrawing asks to sign in, comes back, and gives the proof', async ({ page }) => {
  const email = await register(page);
  // Signed out, but the question about cookies stays answered.
  await page.context().clearCookies({ name: /^fg_(access|refresh)$/ });
  await page.goto('/');
  await link(page, withdrawLink).click();
  await expect(page).toHaveURL('/inloggen');
  await expect(page.getByText('Log in om je aankoop te herroepen.')).toBeVisible();
  await expect(link(page, 'Of stuur ons een bericht')).toBeVisible();
  await fits(page);
  await link(page, 'Lukt het niet? Herroep op papier').click();
  await expect(title(page)).toHaveText('Liever op papier?');
  await page.goto('/herroepen');
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel('Wachtwoord').fill(password);
  await page.getByRole('button', { name: 'Open mijn post' }).click();
  await expect(page).toHaveURL('/herroepen');
  await expect(title(page)).toHaveText('Toch maar niet?');
  await page.getByLabel('Je naam').fill('');
  await confirm(page).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(2);
  await fits(page);

  await page.getByLabel('Je naam').fill('Lotte Peeters');
  await page.getByLabel(/^Welke aankoop/).fill('Het abonnement van vorige week');
  await confirm(page).click();
  await expect(title(page)).toHaveText('Afgescheurd en klaar');
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('We hebben je herroeping goed ontvangen.');
  await expect(page.getByText('We zoeken je aankoop op')).toBeVisible();
  await fits(page);
  // The worker sends it in its next round, which is every minute.
  test.setTimeout(150_000);
  await expect
    .poll(() => mailedText(page, email), { timeout: 90_000, intervals: [2_000] })
    .toMatch(/Het abonnement van vorige week[\s\S]* om \d\d\.\d\d uur/);
});

test('who just paid tears the subscription off, and the money goes back', async ({ page }) => {
  const { family } = await setUp(page, []);
  await page.goto(`${family}/abonnement`);
  await link(page, withdrawLink).click();
  await expect(title(page)).toHaveText('Toch maar niet?');
  await expect(page.getByText(/^Tot en met \d+ \S+ kan het nog$/)).toBeVisible();
  await expect(page.getByText(/nog 14 dagen\.$/)).toBeVisible();
  await expect(page.getByLabel('Je naam')).toHaveValue('Lotte Peeters');
  await expect(page.getByLabel(/^Welke aankoop/)).toHaveValue(/^\d{4}-\d{6}$/);
  await fits(page);
  await confirm(page).click();
  await expect(page.getByText(/^€\s.+, ten laatste op \d+ \S+$/)).toBeVisible();
  await fits(page);

  await page.goto(`${family}/abonnement`);
  await expect(title(page)).toHaveText('Een klein begin');
  await page.goto('/herroepen');
  await expect(page.getByLabel(/^Welke aankoop/)).toHaveValue('');
});

test('the form on paper is one sheet, for everybody', async ({ page }) => {
  await page.goto('/juridisch');
  await page.getByText('Veertien dagen bedenktijd').click();
  await link(page, 'print het formulier').click();
  await expect(title(page)).toHaveText('Liever op papier?');
  await expect(page.getByText('dat ik onze overeenkomst')).toBeVisible();
  await fits(page);
  const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText('naam, adres en e-mail van de zaak')).toBeHidden();
});
