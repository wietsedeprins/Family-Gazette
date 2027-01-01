import { expect, type Page, test } from '@playwright/test';
import { fits, join, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const writes = 'Schrijft mee';

/** Makes an account and a family, and answers with the address of its street. */
async function openFamily(page: Page): Promise<string> {
  await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await page.getByRole('link', { name: 'Familie Peeters' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('De straat van Familie Peeters');
  return new URL(page.url()).pathname;
}

const words = (page: Page) => page.getByRole('textbox', { name: 'Je bericht', exact: true });
const send = (page: Page) => page.getByRole('button', { name: /^(Roep het over|Stuur)$/ });
const said = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text });
const more = (page: Page, text: string) => said(page, text).getByRole('button', { name: /^Meer/ });

async function say(page: Page, text: string) {
  await words(page).fill(text);
  await send(page).click();
  await expect(said(page, text)).toBeVisible();
  await expect(words(page)).toHaveValue('');
}

test('two people talk: unread, live, changed, and taken back', async ({ page, browser }) => {
  const family = await openFamily(page);
  const bram = await join(page, browser, family, writes, 'Bram Peeters');
  const chat = `${family}/over-de-straat`;
  await page.goto(chat);
  await expect(page.getByText('Alleen jullie twee lezen mee.')).toBeVisible();
  await expect(page.getByText('Het is nog stil in de straat.')).toBeVisible();
  await expect(send(page)).toBeDisabled();
  await say(page, 'Wie haalt oma zondag op?');
  await say(page, 'Ik heb de auto tot vier uur.');

  await bram.goto(family);
  await bram.getByRole('link', { name: 'Praat over de straat 2 nieuwe berichten' }).click();
  await expect(bram.getByRole('listitem').filter({ hasText: '2 nieuwe berichten' })).toBeVisible();
  await say(bram, 'Ik! Dan rijden we langs de zee.');
  await expect(bram.getByRole('listitem').filter({ hasText: 'nieuwe berichten' })).toHaveCount(0);

  // Without reloading, a few seconds later.
  await expect(said(page, 'langs de zee')).toBeVisible({ timeout: 20_000 });
  await expect(said(page, 'langs de zee')).toContainText('Bram Peeters');
  await bram.goto(family);
  await expect(bram.getByRole('link', { name: 'Praat over de straat', exact: true })).toBeVisible();

  await bram.goto(chat);
  await more(bram, 'langs de zee').click();
  await bram.getByRole('button', { name: 'Aanpassen' }).click();
  await bram.getByRole('textbox', { name: 'Je bericht aanpassen' }).fill('Ik! Langs het bos.');
  await bram.getByRole('button', { name: 'Bewaar' }).click();
  await expect(said(bram, 'Langs het bos.')).toContainText('aangepast');
  await expect(said(page, 'Langs het bos.')).toBeVisible({ timeout: 20_000 });

  await more(bram, 'Langs het bos.').click();
  await bram.getByRole('button', { name: 'Verwijderen' }).click();
  await bram.getByRole('button', { name: 'Ja, verwijder' }).click();
  await expect(bram.getByText('Jouw bericht is verwijderd.')).toBeVisible();
  await expect(page.getByText('Een bericht van Bram Peeters is verwijderd.')).toBeVisible({
    timeout: 20_000,
  });
  await bram.context().close();
});

test('a photo goes along, and a file that is no photo does not', async ({ page }) => {
  const family = await openFamily(page);
  await page.goto(`${family}/over-de-straat`);
  const file = page.getByLabel('Kies een foto');
  await file.setInputFiles({
    name: 'kat.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('GIF89a'),
  });
  await expect(page.getByText('Kies een foto van het type JPEG, PNG of HEIC.')).toBeVisible();

  await file.setInputFiles({
    name: 'flip.jpg',
    mimeType: 'image/jpeg',
    buffer: await page.screenshot({ type: 'jpeg' }),
  });
  await expect(page.getByText('Klaar om mee te sturen')).toBeVisible();
  await send(page).click();
  const photo = page.getByRole('img', { name: 'Foto van Lotte Peeters' });
  await expect
    .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(200);
  await expect(page.getByText('Klaar om mee te sturen')).toHaveCount(0);
});

test('a report reaches the admin, who removes the message and silences its author', async ({
  page,
  browser,
}) => {
  const family = await openFamily(page);
  const bram = await join(page, browser, family, writes, 'Bram Peeters');
  const noor = await join(page, browser, family, 'Leest alleen mee', 'Noor Peeters');
  const chat = `${family}/over-de-straat`;
  await bram.goto(chat);
  await say(bram, 'Jij vergeet oma toch altijd.');

  await noor.goto(chat);
  await expect(noor.getByText('Je leest hier alleen mee.')).toBeVisible();
  await expect(words(noor)).toHaveCount(0);
  await more(noor, 'Jij vergeet').click();
  await noor.getByRole('button', { name: 'Melden' }).click();
  await expect(noor.getByText('Bram Peeters weet niet dat jij het meldt.')).toBeVisible();
  await noor.getByLabel('Het is te persoonlijk').check();
  await noor.getByRole('button', { name: 'Meld het bericht' }).click();
  await expect(noor.getByText(/^Bedankt om het te melden/)).toBeVisible();
  await noor.getByRole('button', { name: 'Terug naar de chat' }).click();

  await bram.goto(`${chat}/meldingen`);
  await expect(bram.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  await page.goto(chat);
  await page.getByRole('link', { name: 'Meldingen (1)' }).click();
  await expect(page.getByText('Het is te persoonlijk. Gemeld: vandaag.')).toBeVisible();
  await expect(page.getByText('Noor Peeters')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zet even stil: Bram Peeters' }).click();
  await expect(page.getByText('Bram Peeters, staat stil')).toBeVisible();
  await page.getByRole('button', { name: 'Verwijder het bericht van Bram Peeters' }).click();
  await expect(page.getByText('Er is niets gemeld.')).toBeVisible();

  // His screen was still open from before, so the refusal tells him.
  await bram.goto(chat);
  await expect(bram.getByText('Jouw bericht is verwijderd.')).toBeVisible();
  await expect(bram.getByText(/Meelezen kan nog wel/)).toBeVisible();
  await page.getByRole('button', { name: 'Laat weer schrijven: Bram Peeters' }).click();
  await expect(page.getByText('staat stil')).toHaveCount(0);
  await bram.reload();
  await say(bram, 'Sorry, dat was niet lief.');
  await Promise.all([bram.context().close(), noor.context().close()]);
});

test('older messages come in above, without moving what someone reads', async ({ page }) => {
  const family = await openFamily(page);
  await page.goto(`${family}/over-de-straat`);
  for (let number = 1; number <= 28; number++) {
    await say(page, `Bericht nummer ${number}.`);
  }
  await page.reload();
  await expect(said(page, 'nummer 28.')).toBeInViewport();
  await expect(said(page, 'nummer 3.')).toHaveCount(0);
  const older = page.getByRole('button', { name: 'Vroeger in het gesprek' });
  await older.scrollIntoViewIfNeeded();
  const before = await said(page, 'nummer 4.').boundingBox();
  await older.click();
  await expect(said(page, 'nummer 1.')).toHaveCount(1);
  await expect(older).toHaveCount(0);
  const after = await said(page, 'nummer 4.').boundingBox();
  // The button itself is gone, and nothing else moved.
  expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(80);
});

test('the chat of another family is out of reach, also for its data', async ({ page, browser }) => {
  const family = await openFamily(page);
  const asked = page.waitForRequest(/over-de-straat\/[^/]+\?after=/);
  await page.goto(`${family}/over-de-straat`);
  const data = (await asked).url();
  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  for (const path of ['', '/meldingen']) {
    await stranger.goto(`${family}/over-de-straat${path}`);
    await expect(stranger.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  }
  expect((await stranger.request.get(data)).status()).toBe(404);
  await stranger.context().close();
});

test('the chat fits small screens and has no detectable accessibility problems', async ({
  page,
  browser,
}) => {
  const family = await openFamily(page);
  const bram = await join(page, browser, family, writes, 'Bram Peeters');
  await bram.goto(`${family}/over-de-straat`);
  await fits(bram);
  await say(bram, 'Een-lang-woord-zonder-spaties-'.repeat(4));
  await page.goto(family);
  await fits(page);
  await page.goto(`${family}/over-de-straat`);
  await expect(page.getByRole('listitem').filter({ hasText: '1 nieuw bericht' })).toBeVisible();
  await say(page, 'Dat past nog net.');
  await more(page, 'Dat past').click();
  await fits(page);
  await more(page, 'Een-lang').click();
  await page.getByRole('button', { name: 'Melden' }).click();
  await fits(page);
  await page.getByRole('button', { name: 'Toch niet' }).click();
  await more(bram, 'Dat past').click({ timeout: 20_000 });
  await bram.getByRole('button', { name: 'Melden' }).click();
  await bram.getByRole('button', { name: 'Meld het bericht' }).click();
  await expect(bram.getByText(/komt van de enige beheerder/)).toBeVisible();
  await page.goto(`${family}/over-de-straat/meldingen`);
  await expect(page.getByText('Er is niets gemeld.')).toBeVisible();
  await fits(page);
  await bram.context().close();
});
