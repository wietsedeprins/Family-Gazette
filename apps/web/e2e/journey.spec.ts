import { expect, type Page, test } from '@playwright/test';
import { button, drawn, link, makeGazette, pages } from './gazette';
import { join, login, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** The page looks again by itself. */
const soon = { timeout: 25_000 };

/**
 * The whole product in one go, as a family meets it. Nothing here calls the API directly: when
 * this passes, somebody with only a browser can get from the front door to a gazette on paper.
 */
test('from a new account to a gazette on paper, and a present for somebody else', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);

  const family = await test.step('register and make a family', async () => {
    await register(page);
    await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
    await button(page, 'Hang de bus op').click();
    await link(page, 'Familie Peeters').click();
    await expect(title(page)).toHaveText('De straat van Familie Peeters');
    return new URL(page.url()).pathname;
  });

  const karim = await test.step('invite a brother', () =>
    join(page, browser, family, 'Schrijft mee', 'Karim Peeters'));

  const kiosk = await test.step('add a recipient', async () => {
    await page.goto(`${family}/adressen/nieuw`);
    await page.getByLabel(/Naam in de krant/).fill('Oma Jeanne');
    await page.getByLabel('Straat en nummer').fill('Lindestraat 12');
    await page.getByLabel('Postcode').fill('9000');
    await page.getByLabel('Gemeente').fill('Gent');
    await button(page, 'Bewaar dit adres').click();
    await expect(page.getByRole('heading', { name: 'Oma Jeanne' })).toBeVisible();
    return `${family}/kiosk`;
  });

  await test.step('messages from both, with a photo', async () => {
    await page.goto(`${family}/berichten/nieuw`);
    await page.getByLabel(/Kies foto’s|Foto erbij/).setInputFiles({
      name: 'zee.jpg',
      mimeType: 'image/jpeg',
      buffer: await page.screenshot({ type: 'jpeg' }),
    });
    await expect(page.getByText('1 van 3 foto’s')).toBeVisible();
    await page.getByRole('textbox', { name: 'Je bericht' }).fill('Oostende gehaald, wind op kop.');
    await button(page, 'Hang het aan de lijn').click();
    await expect(page.getByRole('article').filter({ hasText: 'Oostende' })).toBeVisible();
    await karim.goto(`${family}/berichten/nieuw`);
    await karim.getByRole('textbox', { name: 'Je bericht' }).fill('De tomaten zijn rijp.');
    await button(karim, 'Hang het aan de lijn').click();
    await expect(karim.getByRole('article').filter({ hasText: 'tomaten' })).toBeVisible();
  });

  await test.step('a plan with paper, at the pretended payment company', async () => {
    await page.goto(`${family}/abonnement/kiezen`);
    await button(page, 'Neem Op papier').click();
    await button(page, 'Betaal').first().click();
    await expect(title(page)).toHaveText('Het is geplant', soon);
  });

  await test.step('make the gazette and read it on a screen', async () => {
    await makeGazette(page, kiosk);
    await button(page, 'Keur de krant goed').click();
    await expect(link(page, 'Laat afdrukken')).toBeVisible(drawn);
    // Who only helped with the writing reads the same gazette.
    await karim.goto(page.url());
    await expect(pages(karim)).toBeVisible();
    await button(karim, 'Lees in grote letters').click();
    const large = karim.getByRole('dialog', { name: 'In grote letters' });
    await expect(large.getByText('Oostende gehaald, wind op kop.')).toBeVisible();
    await expect(large.getByText('De tomaten zijn rijp.')).toBeVisible();
    await karim.keyboard.press('Escape');
  });

  await test.step('print it, up to the letterbox', async () => {
    await link(page, 'Laat afdrukken').click();
    await button(page, 'Bestel de afdruk').click();
    await expect(title(page)).toHaveText(/staat klaar op het perron$/);
    const number = /bestelling (\d+)\./.exec(await page.getByRole('main').innerText())?.[1] ?? '';
    const printer = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
    await login(printer, 'drukker@demo.local', 'ochtendronde-demo');
    await link(printer, 'De drukkerij').click();
    await expect(link(printer, `Drukpakket van bestelling ${number}`)).toBeVisible(soon);
    await button(printer, `Start met drukken, bestelling ${number}`).click();
    await button(printer, `Klaar met drukken, bestelling ${number}`).click();
    const row = printer.getByRole('row', { name: new RegExp(number) });
    await row.getByText('Is verstuurd').click();
    await button(printer, 'Meld het vertrek').click();
    await button(printer, `Is geleverd, bestelling ${number}`).click();
    await expect(title(page)).toHaveText(/is aangekomen$/, soon);
    await printer.context().close();
  });

  await test.step('give a subscription, and see it unpacked', async () => {
    await page.goto('/cadeau/geven');
    await page.getByLabel('Voor wie is het?').fill('Karim');
    await button(page, /^Betaal/).click();
    await button(page, 'Betaal').click();
    await link(page, 'Naar het zakje').click(soon);
    await link(page, 'Bekijk en print de bon').click(soon);
    const code = (await page.getByText(/^(\w{4}-){3}\w{4}$/).innerText()).trim();

    await karim.goto('/families/nieuw');
    await karim.getByLabel(/Naam op de bus/).fill('Familie Janssens');
    await button(karim, 'Hang de bus op').click();
    await expect(link(karim, 'Familie Janssens')).toBeVisible();
    await karim.goto('about:blank');
    await karim.goto(`/cadeau#${code}`);
    await expect(title(karim)).toHaveText('Een zakje van Lotte Peeters');
    await karim.getByLabel('Voor welke straat?').selectOption('Familie Janssens');
    await button(karim, 'Pak het cadeau uit').click();
    await expect(karim.getByRole('status')).toHaveText('Het zakje is uitgepakt.');
    await karim.context().close();
  });
});
