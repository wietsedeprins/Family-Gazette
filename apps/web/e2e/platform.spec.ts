import { expect, type Page, test } from '@playwright/test';
import { button, drawn, link, makeGazette, setUp } from './gazette';
import { fits, join, login, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const address = {
  line1: 'Lindestraat 12',
  line2: '',
  postalCode: '9000',
  city: 'Gent',
  region: '',
  countryCode: 'BE',
};

/** A gazette that is approved, with its file for the printer. */
async function approve(page: Page, kiosk: string) {
  await makeGazette(page, kiosk);
  await button(page, 'Keur de krant goed').click();
  await expect(link(page, 'Laat afdrukken')).toBeVisible(drawn);
}
const now = (page: Page) => page.getByRole('listitem').and(page.locator('[aria-current=step]'));
const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** The page looks again by itself, at most 15 seconds later. */
const soon = { timeout: 25_000 };

test('a print: ordered, printed by our own people, and followed to the letterbox', async ({
  page,
  browser,
}) => {
  test.slow();
  const { family, send, kiosk } = await setUp(page, ['Oostende gehaald.'], address);
  await send(`${family}/recipients`, { displayName: 'Opa Marcel', deliveryMode: 'digital' });
  const reader = await join(page, browser, family, 'Leest alleen mee');
  await approve(page, kiosk);

  // The same words, large enough for tired eyes.
  await button(page, 'Lees in grote letters').click();
  await expect(
    page.getByRole('dialog', { name: 'In grote letters' }).getByText('Oostende gehaald.'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await link(page, 'Laat afdrukken').click();
  await expect(title(page)).toHaveText(/staat op het perron$/);
  await expect(page.getByRole('radio', { name: /Opa Marcel/ })).toBeDisabled();
  await expect(link(page, 'Vul eerst het adres aan')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Oma Jeanne/ })).toBeChecked();
  await button(page, 'Eén meer').click();
  await button(page, 'Bestel de afdruk').click();
  await expect(title(page)).toHaveText(/^De krant van .* staat klaar op het perron$/);
  await expect(now(page)).toContainText('Besteld');
  await expect(page.getByText('Lindestraat 12, 9000 Gent').first()).toBeVisible();
  const order = page.url();
  const number = /bestelling (\d+)\./.exec(await page.getByRole('main').innerText())?.[1] ?? '';
  await expect(page.getByText('Twee exemplaren')).toHaveCount(0);
  await expect(page.getByText(`2 exemplaren voor Oma Jeanne, bestelling ${number}.`)).toBeVisible();
  // One that is on its way stands in the way of a second one.
  await expect(link(page, 'Vul het adres van Opa Marcel aan')).toBeVisible();
  const news = page.getByLabel('Laat me weten wanneer er iets verandert');
  await news.uncheck();
  await page.reload();
  await expect(news).not.toBeChecked();

  // Whoever only reads can follow it, without the address and without changing anything.
  await reader.goto(order);
  await expect(now(reader)).toContainText('Besteld');
  await expect(reader.getByText('Lindestraat')).toHaveCount(0);
  await expect(reader.getByText('Bestelling annuleren')).toHaveCount(0);
  expect((await reader.request.get('/drukkerij')).status()).toBe(404);
  await reader.context().close();

  const printer = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await login(printer, 'drukker@demo.local', 'ochtendronde-demo');
  await link(printer, 'De drukkerij').click();
  await link(printer, /^Te drukken/).click();
  await expect(printer).toHaveURL(/stand=to_print/);
  await printer.getByLabel('Drukker', { exact: true }).selectOption('Eigen drukkerij');
  await expect(printer).toHaveURL(/drukker=in_house/);
  const row = printer.getByRole('row', { name: new RegExp(number) });
  await expect(row).toContainText('Gent');
  await expect(printer.getByText('Lindestraat')).toHaveCount(0);
  const pack = link(printer, `Drukpakket van bestelling ${number}`);
  await expect(pack).toBeVisible(soon);
  const file = await printer.request.get((await pack.getAttribute('href')) ?? '');
  expect((await file.body()).subarray(0, 2).toString()).toBe('PK');
  await button(printer, `Start met drukken, bestelling ${number}`).click();
  await expect(row).toHaveCount(0);
  await link(printer, /^Alles/).click();
  await button(printer, `Klaar met drukken, bestelling ${number}`).click();
  await row.getByText('Is verstuurd').click();
  await printer.getByLabel('Vervoerder, als je wil').fill('bpost');
  await printer.getByLabel('Code om te volgen').fill('BE123');
  await printer.getByLabel('Link om te volgen').fill('https://track.example/BE123');
  await button(printer, 'Meld het vertrek').click();
  await expect(row).toContainText('bpost BE123');

  await expect(title(page)).toHaveText(/is vertrokken$/, soon);
  await expect(now(page)).toContainText('Onderweg');
  await expect(link(page, 'Volg het pakje met code BE123')).toHaveAttribute(
    'href',
    'https://track.example/BE123',
  );
  await button(printer, `Is geleverd, bestelling ${number}`).click();
  await expect(row).toContainText('Geleverd');
  await printer.context().close();
  await expect(title(page)).toHaveText(/is aangekomen$/, soon);
  await expect(page.getByRole('radio', { name: /Oma Jeanne/ })).toBeEnabled();
});

test('an order that is taken back, and a stranger who finds nothing', async ({ page, browser }) => {
  test.slow();
  const { kiosk } = await setUp(page, ['Oostende gehaald.'], address);
  await approve(page, kiosk);
  await link(page, 'Laat afdrukken').click();
  await fits(page);
  await page.getByLabel('Hoeveel exemplaren?').fill('99');
  await expect(page.getByLabel('Hoeveel exemplaren?')).toHaveValue('20');
  // More than the plan of the family prints in a month.
  await page.getByLabel('Hoeveel exemplaren?').fill('3');
  await button(page, 'Bestel de afdruk').click();
  await expect(now(page)).toContainText('Besteld');
  await page.getByText('Bestelling annuleren').click();
  await fits(page);
  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  await stranger.goto(page.url());
  await expect(stranger.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  await stranger.context().close();

  await button(page, 'Ja, annuleer').click();
  await expect(title(page)).toHaveText(/blijft thuis$/);
  await expect(button(page, 'Bestel de afdruk')).toBeVisible();
});

test('the board of the printing house fits every screen', async ({ page }) => {
  await login(page, 'drukker@demo.local', 'ochtendronde-demo');
  await link(page, 'De drukkerij').click();
  await expect(title(page)).toHaveText('Vertrekbord van de drukkerij');
  await fits(page);
  await link(page, /^Mislukt/).click();
  await expect(page).toHaveURL(/stand=failed/);
});
