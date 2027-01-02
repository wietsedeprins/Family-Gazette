import { expect, type Page, test } from '@playwright/test';
import { link, setUp } from './gazette';
import { fits, mailedText, newAddress } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const withdrawLink = 'Hier de overeenkomst herroepen';
const confirm = (page: Page) => page.getByRole('button', { name: 'Herroeping bevestigen' });

test('somebody who is not signed in withdraws in words, and gets the proof', async ({ page }) => {
  const email = `lotte-${Date.now()}-${Math.random().toString(36).slice(2)}@voorbeeld.be`;
  await page.goto('/');
  await link(page, withdrawLink).click();
  await expect(title(page)).toHaveText('Toch maar niet?');
  await fits(page);
  await confirm(page).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(3);
  await fits(page);

  await page.getByLabel('Je naam').fill('Lotte Peeters');
  await page.getByLabel('Je e-mailadres').fill(email);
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

test('the form on paper is one sheet', async ({ page }) => {
  await page.goto('/herroepen');
  await link(page, /^Liever op papier/).click();
  await expect(title(page)).toHaveText('Liever op papier?');
  await expect(page.getByText('dat ik onze overeenkomst')).toBeVisible();
  await fits(page);
  const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText('naam, adres en e-mail van de zaak')).toBeHidden();
});
