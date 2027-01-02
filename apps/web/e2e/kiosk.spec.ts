import { expect, type Page, test } from '@playwright/test';
import { fits, join, newAddress, password, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const api = 'http://localhost:3001/api/v1';

/** A family with a grandmother, and what Lotte hung on the line today. */
async function setUp(page: Page, bodies: string[]) {
  const email = await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await page.getByRole('link', { name: 'Familie Peeters' }).click();
  await expect(page).toHaveURL(/\/families\/[0-9a-f-]{36}$/);
  const family = new URL(page.url()).pathname;
  const login = await page.request.post(`${api}/auth/login`, { data: { email, password } });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const headers = { authorization: `Bearer ${accessToken}` };
  const send = async (path: string, data?: object) => {
    const response = await page.request.post(`${api}${path}`, { headers, ...(data && { data }) });
    expect(response.ok(), path).toBe(true);
    return (await response.json()) as { id: string };
  };
  const recipient = await send(`${family}/recipients`, {
    displayName: 'Oma Jeanne',
    locale: 'nl-BE',
    deliveryMode: 'digital',
  });
  const messages: string[] = [];
  for (const body of bodies) {
    const { id } = await send(`${family}/messages`, { body });
    await send(`/messages/${id}/submit`);
    messages.push(id);
  }
  return { family, messages, kiosk: `${family}/kiosk?voor=${recipient.id}` };
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const link = (page: Page, name: string | RegExp) => page.getByRole('link', { name });
const pages = (page: Page) => page.getByRole('region', { name: 'De bladzijden' });
/** Drawing takes a browser of its own, and the tests next to this one use the computer too. */
const drawn = { timeout: 45_000 };

async function makeGazette(page: Page, kiosk: string) {
  await page.goto(kiosk);
  await link(page, 'Nieuwe krant').click();
  await page.getByLabel('Titel, als je wil').fill('De Gazet van oma');
  await button(page, 'Maak de krant op').click();
  await expect(button(page, 'Keur de krant goed')).toBeVisible(drawn);
}

test('a gazette: made, read, composed again, approved and read by the family', async ({
  page,
  browser,
}) => {
  test.slow();
  const { family, kiosk } = await setUp(page, ['Oostende gehaald.', 'Ik ben zes!']);
  const guest = await join(page, browser, family, 'Leest alleen mee');
  await makeGazette(page, kiosk);
  await expect(page.getByText('2 bladzijden, alles blijft binnen de snijrand.')).toBeVisible();
  await expect(page.getByText('De Gazet van oma')).toBeVisible();

  // Every page can be read in full, also with the keyboard.
  await pages(page)
    .getByRole('button', { name: /^Bladzijde 1/ })
    .click();
  const large = page.getByRole('dialog', { name: 'Bladzijde 1 van 2' });
  await expect(large.getByRole('img')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Bladzijde 2 van 2' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Whoever only reads does not see a proof.
  await guest.goto(`${family}/kiosk`);
  await expect(guest.getByText('Zodra een krant is goedgekeurd, hangt ze hier.')).toBeVisible();
  await expect(link(guest, 'Nieuwe krant')).toHaveCount(0);

  const before = page.url();
  await page.getByText('Andere titel').click();
  await page.getByLabel('Titel, als je wil').fill('Nieuws voor oma');
  await button(page, 'Maak zo opnieuw op').click();
  await expect(page).not.toHaveURL(before);
  await expect(page.getByText('Nieuws voor oma')).toBeVisible();
  await button(page, 'Keur de krant goed').click(drawn);
  await expect(page.getByText('De hele familie kan de krant hier lezen.')).toBeVisible(drawn);
  await expect(button(page, 'Opnieuw opmaken')).toHaveCount(0);
  const file = await link(page, 'Open als pdf').getAttribute('href');
  const pdf = await page.request.get(file ?? '');
  expect(pdf.headers()['content-type']).toBe('application/pdf');

  await guest.reload();
  await expect(pages(guest).getByRole('button')).toHaveCount(2);
  await expect(guest.getByText('Toch iets verbeteren')).toHaveCount(0);
  expect((await guest.request.get(file ?? '')).status()).toBe(200);
  await guest.context().close();

  await page.getByText('Toch iets verbeteren').click();
  await button(page, 'Begin een nieuwe versie').click();
  await expect(page.getByText('De bladzijden zijn er nog niet.')).toBeVisible();
  await page.getByText('Leg de krant weg').click();
  await button(page, 'Ja, leg weg').click();
  await expect(page.getByText('De kiosk gaat net open.')).toBeVisible();
});

test('a proof that is out of date has to be made again first', async ({ page }) => {
  test.slow();
  const { family, messages, kiosk } = await setUp(page, ['Oostende gehaald.']);
  await makeGazette(page, kiosk);
  const proof = page.url();
  await page.goto(`${family}/berichten/${messages[0]}/aanpassen`);
  await page.getByRole('textbox', { name: 'Je bericht' }).fill('Oostende gehaald, en terug.');
  await button(page, 'Bewaar dit bericht').click();
  // The words are in the form as well, so only leaving it says that they were kept.
  await expect(page).not.toHaveURL(/aanpassen/);
  await expect(page.getByText('Oostende gehaald, en terug.')).toBeVisible();
  await page.goto(proof);
  await expect(page.getByText(/Een bericht veranderde/)).toBeVisible();
  await expect(button(page, 'Keur de krant goed')).toHaveCount(0);
  await button(page, 'Opnieuw opmaken').click();
  await expect(button(page, 'Keur de krant goed')).toBeVisible(drawn);
});

test('a yearbook, days without messages, and days that are taken', async ({ page }) => {
  test.slow();
  const { kiosk } = await setUp(page, ['Oostende gehaald.']);
  await page.goto(kiosk);
  await link(page, 'Jaarboek maken').click();
  await page.getByLabel('Per onderwerp').check();
  const from = page.getByLabel('Berichten van');
  const to = page.getByLabel('tot en met');
  const [start, end] = [await from.inputValue(), await to.inputValue()];
  await from.fill('2020-01-01');
  await to.fill('2020-12-31');
  await button(page, 'Maak het jaarboek op').click();
  await expect(page.getByText(/In deze periode hangt er niets/)).toBeVisible();
  await expect(page.getByLabel('Per onderwerp')).toBeChecked();
  await from.fill(start);
  await to.fill(end);
  await button(page, 'Maak het jaarboek op').click();
  await expect(button(page, 'Keur het jaarboek goed')).toBeVisible(drawn);
  await expect(link(page, new RegExp(`^Jaarboek ${start.slice(0, 4)}`))).toHaveCount(1);

  await link(page, 'Jaarboek maken').click();
  await button(page, 'Maak het jaarboek op').click();
  await expect(page.getByText('Voor deze dagen ligt er al een in de kiosk.')).toBeVisible();
});

test('a stranger finds nothing, and the kiosk fits small screens without accessibility problems', async ({
  page,
  browser,
}) => {
  test.slow();
  const { family, kiosk } = await setUp(page, ['Oostende gehaald.', 'De kat slaapt.']);
  await page.goto(kiosk);
  await fits(page);
  await link(page, 'Jaarboek maken').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Een nieuw jaarboek');
  await fits(page);
  await makeGazette(page, kiosk);
  await page.getByText('Andere titel').click();
  await fits(page);
  const file = (await link(page, 'Open als pdf').getAttribute('href')) ?? '';
  await pages(page).getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await fits(page);

  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  for (const path of [kiosk, `${family}/kiosk/nieuw`]) {
    await stranger.goto(path);
    await expect(stranger.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  }
  expect((await stranger.request.get(file)).status()).toBe(404);
  await stranger.context().close();
});
