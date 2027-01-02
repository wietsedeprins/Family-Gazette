import { expect, type Page, test } from '@playwright/test';
import { button, link } from './gazette';
import { fits, join, login, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const named = async (page: Page, name: string) =>
  (await page.context().cookies()).find((cookie) => cookie.name === name);

test.describe('the question about the cookie', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('nothing is counted before a yes, and a no takes it back', async ({ page }) => {
    const sent: string[] = [];
    await page.exposeFunction('told', (text: string) => sent.push(text));
    // The test sees a beacon pass by, but not what is in it.
    await page.addInitScript(() => {
      const send = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = (url, data) => {
        const { told } = window as unknown as { told: (text: string) => void };
        if (data instanceof Blob) void data.text().then(told);
        return send(url, data);
      };
    });
    await page.goto('/');
    const question = page.getByRole('region', { name: 'Lust je een koekje?' });
    await expect(question).toBeVisible();
    const sizes = await Promise.all(
      [/^Ja/, /^Nee/].map((name) => question.getByRole('button', { name }).boundingBox()),
    );
    expect(sizes[0]?.width).toBeCloseTo(sizes[1]?.width ?? 0, 0);
    expect(sizes[0]?.height).toBe(sizes[1]?.height);
    await fits(page);

    await question.getByRole('button', { name: /^Nee/ }).click();
    await expect(question).toHaveCount(0);
    expect(await named(page, 'fg_visitor')).toBeUndefined();
    await link(page, 'Inloggen').click();
    await expect(title(page)).toHaveText('Je hebt post');
    expect(sent).toEqual([]);

    await page.goto('/koekjes');
    await expect(page.getByRole('status')).toHaveText(/^Je zei nee/);
    await fits(page);
    await page.getByRole('button', { name: /^Ja/ }).click();
    await expect(page.getByRole('status')).toHaveText(/^Je zei ja/);
    expect(await named(page, 'fg_visitor')).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
    await register(page);
    await expect.poll(() => sent.join()).toContain('"page":"sign-up"');
    await expect.poll(() => sent.join()).toContain('"page":"families"');
    // Only what kind of page it was: no address, and no number that the page could read.
    for (const body of sent) expect(body).toMatch(/^\{"events":\[\{[^/@]*\}\]\}$/);

    await page.goto('/koekjes');
    await page.getByRole('button', { name: /^Nee/ }).click();
    await expect(page.getByRole('status')).toHaveText(/^Je zei nee/);
    expect(await named(page, 'fg_visitor')).toBeUndefined();
  });

  test('takes answers only from our own page', async ({ page }) => {
    const answer = (data: object, site: string) =>
      page.request.post('/metingen/antwoord', { data, headers: { 'sec-fetch-site': site } });
    expect((await answer({ answer: 'yes' }, 'cross-site')).status()).toBe(403);
    expect((await answer({ answer: 'maybe' }, 'same-origin')).status()).toBe(400);
    const events = [{ kind: 'page', page: '/families/geheim' }];
    expect((await page.request.post('/metingen', { data: { events } })).status()).toBe(400);
  });
});

test('the numbers of the shop, and the report of a month on one sheet', async ({ page }) => {
  await login(page, 'beheer@demo.local', 'ochtendronde-demo');
  await expect(page).toHaveURL('/families');
  await page.goto('/beheer');
  await link(page, /Cijfers/).click();
  await expect(title(page)).toHaveText('Vers van de dag');
  const weeks = page.getByRole('list', { name: 'Bezoekers per week' }).getByRole('listitem');
  await expect(weeks).toHaveCount(12);
  await fits(page);
  await link(page, '4 weken').click();
  await expect(weeks).toHaveCount(4);
  await link(page, 'Een jaar').click();
  await expect(weeks).toHaveCount(52);
  await fits(page);
  await link(page, 'Maak het maandrapport').click();
  await expect(title(page)).toHaveText('Vers van de pers');
  await fits(page);
  // What falls off the sheet is not on a second page: it is gone.
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.emulateMedia({ media: 'print' });
  expect(
    await page.getByRole('main').evaluate((sheet) => sheet.scrollHeight - sheet.clientHeight),
  ).toBeLessThanOrEqual(0);
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString(
    'latin1',
  );
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  expect((await page.request.get('/beheer/cijfers/maand?maand=1999-01')).status()).toBe(404);
});

test('a birthday of the family: added, changed, and not for others', async ({ page, browser }) => {
  test.slow();
  await register(page);
  await page.getByLabel(/Naam op de bus/).fill('Familie Peeters');
  await button(page, 'Hang de bus op').click();
  await link(page, 'Familie Peeters').click();
  await expect(title(page)).toHaveText(/De straat van/);
  const family = new URL(page.url()).pathname;
  await link(page, 'Wie is er jarig?').click();
  await expect(page.getByText('De kalender is nog leeg.')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: /^De krant van Familie Peeters sluit/ }),
  ).toBeVisible();

  const order = async (name: string, day: string, month: string, year = '') => {
    await page.getByLabel('Wie is er jarig?').fill(name);
    await page.getByLabel('Dag', { exact: true }).fill(day);
    await page.getByLabel('Maand', { exact: true }).selectOption(month);
    await page.getByLabel(/^Geboortejaar/).fill(year);
    await button(page, 'Bestel een taart').click();
  };
  await order('Noor', '31', 'April');
  await expect(page.getByText('Deze dag bestaat niet in die maand.')).toBeVisible();
  await expect(page.getByLabel('Maand', { exact: true })).toHaveValue('4');
  await fits(page);
  await order('Noor', '11', 'Januari', '2021');
  await expect(page.getByText('De taart van Noor staat klaar.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Noor wordt \d+$/ })).toBeVisible();
  await order('Oudtante Marie-Antoinette Vandenbroucke-De Smedt', '29', 'Februari');
  await expect(page.getByRole('heading', { name: /^Oudtante .* is jarig$/ })).toBeVisible();
  await fits(page);

  await button(page, /^Zet uit/).click();
  await expect(page.getByText('De herinnering per mail staat uit.')).toBeVisible();

  const reader = await join(page, browser, family, 'Leest alleen mee');
  await reader.goto(`${family}/verjaardagen`);
  await expect(reader.getByRole('heading', { name: /^Noor wordt/ })).toBeVisible();
  await expect(button(reader, 'Bestel een taart')).toHaveCount(0);
  await expect(link(reader, /^Pas aan/)).toHaveCount(0);

  await page.goto(`${family}/verjaardagen`);
  await link(page, 'Pas aan: Noor').click();
  await page.waitForURL(/\/verjaardagen\/[\da-f-]{36}$/);
  const change = new URL(page.url()).pathname;
  expect((await reader.request.get(change)).status()).toBe(404);
  await reader.context().close();
  await fits(page);
  await page.getByLabel('Wie is er jarig?').fill('Nora');
  await button(page, 'Bewaar').click();
  await expect(page.getByRole('heading', { name: /^Nora wordt/ })).toBeVisible();
  await link(page, 'Pas aan: Nora').click();
  await button(page, 'Haal deze verjaardag weg').click();
  await expect(page.getByRole('heading', { name: /^Oudtante/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Nora/ })).toHaveCount(0);

  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  expect((await stranger.request.get(`${family}/verjaardagen`)).status()).toBe(404);
  await stranger.context().close();

  await page.goto(`${family}/instellingen`);
  await page.getByLabel('Elke maand op').selectOption('Geen vaste dag, en geen herinneringen');
  await button(page, 'Bewaar de dag').click();
  await expect(title(page)).toHaveText(/De straat van/);
  await page.goto(`${family}/verjaardagen`);
  await expect(page.getByRole('heading', { name: /^De krant van/ })).toHaveCount(0);
  await page.goto(`${family}/instellingen`);
  await expect(page.getByLabel('Elke maand op')).toHaveValue('');
  await fits(page);
});
