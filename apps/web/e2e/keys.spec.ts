import { expect, type Page, test } from '@playwright/test';
import { button, link, setUp } from './gazette';
import { fits, join, login, mailedText, newAddress, password, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** The page looks again by itself. */
const soon = { timeout: 45_000 };

test('a borrowed key: with a reason, seen by the family, and hung back', async ({
  page,
  browser,
}) => {
  test.slow();
  const { family } = await setUp(page, ['Een geheim recept voor wafels.']);
  const familyId = family.split('/').at(-1) ?? '';

  const office = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await login(office, 'beheer@demo.local', 'ochtendronde-demo');
  await link(office, 'De sleutelkast').click();
  await expect(title(office)).toHaveText(/^Goeie\w+, Wout$/);
  await expect(office.getByRole('list', { name: 'De sleutels' }).getByRole('link')).toHaveCount(8);
  await fits(office);
  for (const list of ['mensen', 'accounts', 'kranten', 'abonnementen', 'logboek']) {
    await office.goto(`/beheer/${list}`);
    await expect(office.getByRole('list').getByRole('listitem').first()).toBeVisible();
  }
  await fits(office);
  expect((await office.request.get('/beheer/iets-anders')).status()).toBe(404);

  await office.goto('/beheer');
  await office.getByRole('searchbox').fill(familyId);
  await button(office, 'Zoek').click();
  await expect(office.getByRole('list', { name: 'Families' })).toContainText('Familie Peeters');
  await fits(office);
  await link(office, /^Leen de sleutel/)
    .first()
    .click();
  await expect(title(office)).toHaveText('Leen de sleutel van Familie Peeters');
  await fits(office);
  await office.getByLabel('Waarom kijk je mee?').fill('De krant van oma Jeanne kwam niet aan.');
  await office.getByLabel('30 minuten').check();
  await button(office, 'Leen de sleutel voor 30 minuten').click();
  await expect(title(office)).toHaveText('Familie Peeters');
  await expect(office.getByText('Oma Jeanne', { exact: true })).toBeVisible();
  await expect(office.getByText('geheim recept')).toHaveCount(0);
  await fits(office);
  const opened = office.url();

  // The family reads who it is and why, and only the family.
  await page.goto('/families');
  await link(page, 'Jouw gegevens').click();
  await expect(page.getByText('Iemand van Family Gazette kijkt nu mee')).toBeVisible();
  await expect(page.getByText('Wout Claes van Family Gazette')).toBeVisible();
  await expect(page.getByText('De krant van oma Jeanne kwam niet aan.')).toBeVisible();
  await fits(page);
  for (const path of [
    '/beheer',
    '/beheer/mensen',
    '/beheer/zoeken',
    '/beheer/cijfers',
    '/beheer/cijfers/maand',
    '/beheer/meekijken',
    `/beheer/leen/${familyId}`,
    new URL(opened).pathname,
  ]) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
  await page.goto('/families');
  await expect(link(page, 'De sleutelkast')).toHaveCount(0);

  await button(office, 'Hang de sleutel terug').click();
  await expect(title(office)).toHaveText('Geleende sleutels');
  await fits(office);
  await office.goto(opened);
  await expect(title(office)).toHaveText('Deze sleutel hangt terug');
  await page.goto('/gegevens');
  await expect(page.getByText('Je sleutel hangt waar hij hoort')).toBeVisible();
  await office.context().close();

  // The printing house works for the same company, and has no key of the cabinet.
  const printer = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await login(printer, 'drukker@demo.local', 'ochtendronde-demo');
  await expect(link(printer, 'De drukkerij')).toBeVisible();
  await expect(link(printer, 'De sleutelkast')).toHaveCount(0);
  expect((await printer.request.get('/beheer')).status()).toBe(404);
  await printer.context().close();
});

test('your own data: fetched as one file, by nobody else', async ({ page, browser }) => {
  test.slow();
  const email = await register(page);
  await page.goto('/gegevens');
  await expect(page.getByText('Niemand van Family Gazette keek bij jullie binnen.')).toBeVisible();
  await button(page, 'Vraag mijn gegevens').click();
  const file = link(page, 'Haal mijn gegevens op');
  await expect(file).toBeVisible(soon);
  await fits(page);
  const path = (await file.getAttribute('href')) ?? '';
  const download = page.waitForEvent('download');
  await file.click();
  expect((await download).suggestedFilename()).toBe('family-gazette.zip');
  await expect.poll(() => mailedText(page, email)).toContain('/gegevens');

  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  expect((await stranger.request.get(path)).status()).toBe(404);
  await stranger.context().close();
});

test('leaving: not while others need you, with the password, and with second thoughts', async ({
  page,
  browser,
}) => {
  test.slow();
  const { family } = await setUp(page, []);
  const reader = await join(page, browser, family, 'Leest alleen mee');
  await page.goto('/gegevens');
  await page.getByText('Verwijder mijn account', { exact: true }).click();
  await expect(page.getByText(/^Jij bent de enige eigenaar van het account/)).toBeVisible();
  await expect(page.getByLabel('Je wachtwoord')).toHaveCount(0);
  await fits(page);

  await reader.goto('/gegevens');
  await reader.getByText('Verwijder mijn account', { exact: true }).click();
  await expect(reader.getByText(/^Over 30 dagen verdwijnt je account/)).toBeVisible();
  await reader.getByLabel('Je wachtwoord').fill('niet-mijn-wachtwoord');
  await button(reader, 'Ja, verwijder mijn account').click();
  await expect(reader.getByText('Dit wachtwoord klopt niet.')).toBeVisible();
  await fits(reader);
  await reader.getByLabel('Je wachtwoord').fill(password);
  await button(reader, 'Ja, verwijder mijn account').click();
  await expect(reader.getByText(/^Je account verdwijnt op/)).toBeVisible();
  await button(reader, 'Ik blijf toch').click();
  await expect(reader.getByText('Verwijder mijn account', { exact: true })).toBeVisible();
  await reader.context().close();
});
