import { expect, type Page, test } from '@playwright/test';
import { fits, join, newAddress, password, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

/** Makes an account and a family, and ends at its empty washing line. */
async function openLine(page: Page): Promise<{ email: string; line: string }> {
  const email = await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await page.getByRole('link', { name: 'Familie Peeters' }).click();
  await page.getByRole('link', { name: 'Kijk wat er aan de waslijn hangt' }).click();
  await expect(page.getByText('De lijn is nog leeg')).toBeVisible();
  return { email, line: new URL(page.url()).pathname };
}

/** Two real photos, in both file types that a browser can make. */
async function takePhotos(page: Page) {
  return [
    { name: 'een.jpg', mimeType: 'image/jpeg', buffer: await page.screenshot({ type: 'jpeg' }) },
    { name: 'twee.PNG', mimeType: 'image/png', buffer: await page.screenshot({ type: 'png' }) },
  ];
}

const file = (page: Page) => page.getByLabel(/Kies foto’s|Foto erbij/);
const hang = (page: Page) => page.getByRole('button', { name: 'Hang het aan de lijn' });
const words = (page: Page) => page.getByRole('textbox', { name: 'Je bericht' });
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text });

async function post(page: Page, text: string) {
  await page.getByRole('link', { name: 'Bericht ophangen' }).click();
  await words(page).fill(text);
  await hang(page).click();
  await expect(card(page, text)).toBeVisible();
}

test('a message with photos: hung up, changed, taken down, put back and deleted', async ({
  page,
}) => {
  const { line } = await openLine(page);
  await page.getByRole('link', { name: 'Bericht ophangen' }).click();
  await hang(page).click();
  await expect(page.getByText('Schrijf iets of kies een foto.')).toBeVisible();

  await file(page).setInputFiles(await takePhotos(page));
  await expect(page.getByText('2 van 3 foto’s')).toBeVisible();
  await words(page).fill('Oostende gehaald, met de wind op kop.');
  await page.getByText('Herinnering').click();
  await expect(hang(page)).toBeEnabled();
  const order = () =>
    page
      .locator('input[name=mediaIds]')
      .evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
  const [first, second] = await order();
  await page.getByRole('button', { name: 'Hang foto 2 een plaats vroeger' }).click();
  await expect(page.getByText('De foto hangt nu op plaats 1 van 2.')).toBeVisible();
  expect(await order()).toEqual([second, first]);
  // At the start of the line the keyboard goes on with the other button of the same photo.
  await expect(page.getByRole('button', { name: 'Hang foto 1 een plaats later' })).toBeFocused();
  await hang(page).click();

  await expect(page).toHaveURL(line);
  const hung = card(page, 'Oostende gehaald');
  await expect(hung.getByText('Herinnering')).toBeVisible();
  await hung.getByRole('link').click();
  const photos = page.getByRole('article').getByRole('img', { name: /^Foto/ });
  await expect(photos).toHaveCount(2);
  for (const photo of await photos.all()) {
    await photo.scrollIntoViewIfNeeded();
    await expect
      .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(200);
  }

  await page.getByRole('link', { name: 'Aanpassen' }).click();
  await expect.poll(order).toEqual([second, first]);
  await page.getByRole('button', { name: 'Haal foto 1 weg' }).click();
  await words(page).fill('Oostende gehaald, en terug.');
  await page.getByRole('button', { name: 'Bewaar dit bericht' }).click();
  await expect(page.getByText('Oostende gehaald, en terug.')).toBeVisible();
  await expect(photos).toHaveCount(1);

  await page.getByRole('button', { name: 'Haal van de lijn' }).click();
  await expect(page.getByText('De lijn is nog leeg')).toBeVisible();
  await page.getByRole('link', { name: 'Van de lijn gehaald' }).click();
  await card(page, 'en terug').getByRole('link').click();
  await page.getByRole('button', { name: 'Hang het terug' }).click();
  await expect(page.getByRole('button', { name: 'Haal van de lijn' })).toBeVisible();
  await page.getByText('Verwijderen', { exact: true }).click();
  await page.getByRole('button', { name: 'Ja, verwijder dit bericht' }).click();
  await expect(page.getByText('De lijn is nog leeg')).toBeVisible();
});

test('a photo is cut, turned and lit in the darkroom, and can go back to how it was', async ({
  page,
}) => {
  await openLine(page);
  await page.getByRole('link', { name: 'Bericht ophangen' }).click();
  await file(page).setInputFiles((await takePhotos(page)).slice(0, 1));
  const first = page.getByRole('button', { name: 'Bewerk foto 1' });
  await first.click();
  const room = page.getByRole('dialog', { name: 'In de donkere kamer' });
  await expect(room.getByRole('img', { name: 'De foto die je bewerkt' })).toBeVisible();
  await fits(page);

  const size = room.locator('#crop-size');
  await expect(size).toHaveText('De hele foto');
  await room.getByText('Vierkant').click();
  await expect(size).toHaveText(/^Uitsnede van (\d+) bij \1 punten$/);
  const square = await size.textContent();

  // By dragging a corner, and with the keyboard.
  const corner = room.getByRole('button', { name: /^Hoek rechtsonder/ });
  await corner.scrollIntoViewIfNeeded();
  const box = await corner.boundingBox();
  if (!box) throw new Error('The corner has no place.');
  await page.mouse.move(box.x + 22, box.y + 22);
  await page.mouse.down();
  await page.mouse.move(box.x - 40, box.y - 40, { steps: 4 });
  await page.mouse.up();
  await expect(size).not.toHaveText(square ?? '');
  const dragged = await size.textContent();
  await corner.press('Shift+ArrowLeft');
  await expect(size).not.toHaveText(dragged ?? '');
  const cut = /van (\d+) bij/.exec((await size.textContent()) ?? '')?.[1];

  await room.getByRole('button', { name: 'Draai rechts' }).click();
  await room.getByLabel('Helderheid').fill('20');
  await expect(room.getByText('+20')).toBeVisible();
  await room.getByRole('button', { name: 'Bewaar deze foto' }).click();
  await expect(room).toBeHidden();
  await expect(page.getByText('Je bewerkte foto hangt klaar.')).toBeVisible();
  await expect(first).toBeFocused();
  await words(page).fill('Zonder de duim van Karim.');
  await hang(page).click();

  await card(page, 'Zonder de duim').getByRole('link').click();
  const photo = page.getByRole('article').getByRole('img', { name: /^Foto/ });
  await expect(photo).toHaveAttribute('width', cut ?? '');
  await expect(photo).toHaveAttribute('height', cut ?? '');

  // It opens as it was left, and everything can be undone.
  await page.getByRole('link', { name: 'Aanpassen' }).click();
  await first.click();
  await expect(room.getByLabel('Helderheid')).toHaveValue('20');
  await page.keyboard.press('Escape');
  await expect(room).toBeHidden();
  await first.click();
  await room.getByRole('button', { name: 'Zet alles terug' }).click();
  await expect(size).toHaveText('De hele foto');
  await room.getByRole('button', { name: 'Bewaar deze foto' }).click();
  await expect(page.getByText('Bewaar je bericht nog.')).toBeVisible();
  await page.getByRole('button', { name: 'Bewaar dit bericht' }).click();
  await expect(photo).not.toHaveAttribute('width', cut ?? '');
});

test('a draft stays in the basket of its author; a reader only looks', async ({
  page,
  browser,
}) => {
  const { line } = await openLine(page);
  const reader = await join(page, browser, line.replace('/berichten', ''), 'Leest alleen mee');
  await page.goto(`${line}/nieuw`);
  await words(page).fill('Weet je nog, die zomer');
  await page.getByRole('button', { name: 'Bewaar als klad' }).click();
  await expect(page.getByRole('heading', { name: 'Nog in jouw wasmand' })).toBeVisible();

  await reader.goto(line);
  await expect(reader.getByText('De lijn is nog leeg')).toBeVisible();
  await expect(reader.getByRole('link', { name: 'Bericht ophangen' })).toHaveCount(0);

  await page.getByRole('link', { name: /Verder schrijven/ }).click();
  await expect(page).toHaveURL(/\/aanpassen$/);
  const draft = new URL(page.url()).pathname;
  await reader.goto(draft);
  await expect(reader.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();

  await words(page).fill('Weet je nog, die zomer in Bredene?');
  await hang(page).click();
  await expect(card(page, 'in Bredene')).toBeVisible();
  await expect(page.getByText('Nog in jouw wasmand')).toHaveCount(0);

  await reader.goto(line);
  await card(reader, 'in Bredene').getByRole('link').click();
  await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Van Lotte Peeters');
  await expect(reader.getByRole('button')).toHaveCount(0);
  await reader.context().close();
});

test('files that are no photos are refused, and can be taken away', async ({ page }) => {
  const { line } = await openLine(page);
  await page.goto(`${line}/nieuw`);
  await file(page).setInputFiles([
    { name: 'kat.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') },
    { name: 'niet-echt.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<script>') },
  ]);
  await expect(page.getByText('Kies een foto van het type JPEG, PNG of HEIC.')).toBeVisible();
  await expect(page.getByText('Dit is geen foto die we kennen.')).toBeVisible();
  await expect(hang(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Haal foto 2 weg' }).click();
  await page.getByRole('button', { name: 'Haal foto 1 weg' }).click();
  await words(page).fill('Dan maar zonder foto.');
  await hang(page).click();
  await expect(card(page, 'Dan maar zonder foto.')).toBeVisible();
});

test('older messages are one step further', async ({ page, request }) => {
  const { email, line } = await openLine(page);
  const api = 'http://localhost:3001/api/v1';
  const session = await request.post(`${api}/auth/login`, { data: { email, password } });
  const { accessToken } = (await session.json()) as { accessToken: string };
  const headers = { authorization: `Bearer ${accessToken}` };
  for (let number = 1; number <= 10; number++) {
    const made = await request.post(`${api}${line.replace('berichten', 'messages')}`, {
      headers,
      data: { body: `Bericht nummer ${number}.` },
    });
    const { id } = (await made.json()) as { id: string };
    await request.post(`${api}/messages/${id}/submit`, { headers });
  }
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(9);
  await expect(page.getByRole('article').first()).toContainText('Bericht nummer 10.');
  await page.getByRole('link', { name: 'Oudere berichten' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(card(page, 'Bericht nummer 1.')).toBeVisible();
  await page.getByRole('link', { name: 'Terug naar de nieuwste' }).click();
  await expect(page.getByRole('article')).toHaveCount(9);
});

test('the washing line of another family is out of reach', async ({ page, browser }) => {
  const { line } = await openLine(page);
  await post(page, 'Alleen voor ons.');
  const message = await card(page, 'Alleen voor ons.').getByRole('link').getAttribute('href');
  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  for (const path of [line, `${line}/nieuw`, `${line}/archief`, message ?? '']) {
    await stranger.goto(path);
    await expect(stranger.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  }
  await stranger.context().close();
});

test('the washing line fits small screens and has no detectable accessibility problems', async ({
  page,
}) => {
  const { line } = await openLine(page);
  await fits(page);
  await page.goto(`${line}/nieuw`);
  await file(page).setInputFiles(await takePhotos(page));
  await words(page).fill('Een-lang-woord-zonder-spaties-'.repeat(4));
  await expect(hang(page)).toBeEnabled();
  await fits(page);
  await page.getByRole('button', { name: 'Bewaar als klad' }).click();
  await expect(page.getByText('Nog in jouw wasmand')).toBeVisible();
  await fits(page);
  await page.getByRole('link', { name: /Verder schrijven/ }).click();
  await hang(page).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await fits(page);
  await page.getByRole('article').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Van Lotte Peeters');
  await fits(page);
});
