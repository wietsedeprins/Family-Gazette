import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { link } from './gazette';
import { fits, mailedText, newAddress } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const title = (page: Page) => page.getByRole('heading', { level: 1 });

test('somebody without an account rings a bell, and the question arrives', async ({ page }) => {
  await page.goto('/');
  await link(page, 'Contact').click();
  await expect(title(page)).toHaveText('Bel gerust aan');
  // Nobody filled in an address in `.env.example`, and the page does not hide that.
  await expect(page.getByText('straat, nummer, gemeente')).toBeVisible();
  await fits(page);

  await page.getByLabel('Een woonzorgcentrum').check();
  await page.getByLabel('Je naam').fill('Lotte');
  await page.getByLabel('Je e-mailadres').fill('lotte');
  const ring = page.getByRole('button', { name: 'Bel aan' });
  await ring.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(2);
  await expect(page.getByLabel('Een woonzorgcentrum')).toBeChecked();
  await expect(page.getByLabel('Je naam')).toHaveValue('Lotte');
  await fits(page);

  const question = `Kan oma de krant krijgen? ${randomUUID()}`;
  await page.getByLabel('Je e-mailadres').fill('lotte@voorbeeld.be');
  await page.getByLabel('Je bericht').fill(question);
  await ring.click();
  await expect(page.getByRole('status')).toHaveText(/^Je bericht is binnen/);
  await expect(title(page)).toHaveText('Ding dong!');
  await fits(page);
  await expect
    .poll(() => mailedText(page, 'no-reply@familygazette.local', question))
    .toContain('Lotte (lotte@voorbeeld.be) schreef:');
});

test('the house rules and the closed curtains', async ({ page }) => {
  await page.goto('/contact');
  await link(page, 'Juridisch').click();
  await expect(title(page)).toHaveText('De huisregels');
  await expect(page.getByText('Een jurist leest hem nog na.')).toBeVisible();
  const rule = page.getByText('Je krijgt het volledige bedrag terug');
  await expect(rule).toBeHidden();
  await page.getByText('Veertien dagen bedenktijd').click();
  await expect(rule).toBeVisible();
  await expect(link(page, 'Hier de overeenkomst herroepen')).toBeVisible();
  await fits(page);

  await link(page, 'Privacy').click();
  await expect(title(page)).toHaveText('De gordijnen blijven dicht');
  await expect(page.getByText('400 dagen')).toBeVisible();
  await fits(page);
  await link(page, 'Over de koekjes').click();
  await expect(title(page)).toHaveText('Lust je een koekje?');
});
