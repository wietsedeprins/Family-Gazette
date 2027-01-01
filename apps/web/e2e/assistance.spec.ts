import { expect, type Locator, type Page, test } from '@playwright/test';
import { fits, join, newAddress, password, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const api = 'http://localhost:3001/api/v1';

/** A family with a grandfather who reads French, and what Lotte hung on the line. */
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
    displayName: 'Opa Marcel',
    locale: 'fr-BE',
    deliveryMode: 'digital',
  });
  for (const body of bodies) {
    const { id } = await send(`${family}/messages`, { body });
    await send(`/messages/${id}/submit`);
  }
  return { family, gazette: `${family}/krant/${recipient.id}` };
}

const button = (on: Page | Locator, name: string | RegExp) => on.getByRole('button', { name });
const signs = (page: Page) => page.getByRole('navigation', { name: 'Berichten' });

test('a translation is machine work until someone approves it', async ({ page }) => {
  const { family } = await setUp(page, ['Oostende gehaald.', 'Ik ben zes!']);
  await page.reload();
  await page.getByRole('link', { name: 'Krant klaarmaken: Opa Marcel' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Opa Marcel leest Frans');
  await button(page, 'Vertaal de 2 die nog ontbreken').click();
  await expect(signs(page).getByText('Lees na')).toHaveCount(2);

  await signs(page)
    .getByRole('link', { name: /Ik ben zes/ })
    .click();
  await expect(page.getByText('Frans, vertaald door software')).toBeVisible();
  await expect(
    page.getByRole('paragraph').filter({ hasText: '[fr-BE] Ik ben zes!' }),
  ).toBeVisible();
  await page.getByText('Zelf verbeteren').click();
  await page.getByLabel('Jouw vertaling').fill('J’ai six ans !');
  await button(page, 'Bewaar mijn vertaling').click();
  await expect(page.getByText('Frans, nagelezen door Lotte Peeters')).toBeVisible();
  await button(page, 'Schroef vast').click();
  await expect(page.getByText('Frans, goedgekeurd door Lotte Peeters')).toBeVisible();
  await expect(signs(page).getByText('Goedgekeurd')).toHaveCount(1);
  await expect(button(page, 'Opnieuw vertalen')).toHaveCount(0);

  await page.getByRole('link', { name: 'Lees het volgende bord na' }).click();
  await expect(
    page.getByRole('paragraph').filter({ hasText: '[fr-BE] Oostende gehaald.' }),
  ).toBeVisible();
  await button(page, 'Opnieuw vertalen').click();
  await expect(
    page.getByRole('paragraph').filter({ hasText: '[fr-BE] Oostende gehaald.' }),
  ).toBeVisible();

  // The line still shows what was written.
  await page.goto(`${family}/berichten`);
  await expect(page.getByRole('article').first()).toContainText('Ik ben zes!');
});

test('layout suggestions wait for a yes or a no', async ({ page }) => {
  const { gazette } = await setUp(page, ['Oostende gehaald.', 'Ik ben zes!', 'De kat slaapt.']);
  await page.goto(gazette);
  await button(page, 'Vraag voorstellen').click();
  await expect(page.getByRole('img', { name: 'Voorbeeld van de eerste bladzijde' })).toBeVisible();
  const post = page.getByRole('listitem').filter({ hasText: 'Verdeling' });
  await button(post, /^Doe maar/).click();
  await expect(post.getByText('goedgekeurd')).toBeVisible();
  await button(post, /^Toch niet/).click();
  await expect(post.getByText('liever niet')).toBeVisible();

  await page.getByLabel('Berichten van').fill('2020-01-01');
  await page.getByLabel('tot en met').fill('2020-01-31');
  await button(page, 'Vraag nieuwe voorstellen').click();
  await expect(page.getByText(/In deze periode hangt er niets/)).toBeVisible();
});

test('the switch stops what leaves the product; a contributor cannot use it', async ({
  page,
  browser,
}) => {
  const { family, gazette } = await setUp(page, ['Oostende gehaald.']);
  const guest = await join(page, browser, family, 'Schrijft mee');
  await page.goto(gazette);
  const toggle = page.getByRole('switch', { name: 'Hulp van buitenaf' });
  await expect(toggle).toBeChecked();
  await expect(button(page, 'Vertaal dit bericht')).toBeVisible();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(button(page, 'Vertaal dit bericht')).toHaveCount(0);
  await expect(page.getByText(/Er vertrekt niets/)).toBeVisible();

  await guest.goto(`${family}/berichten`);
  await guest.getByRole('link', { name: 'Vertalingen' }).click();
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText(
    'Jullie berichten in het Frans',
  );
  await expect(guest.getByText(/Wie het account beheert/)).toBeVisible();
  await expect(guest.getByRole('switch')).toHaveCount(0);
  await guest.goto(gazette);
  await expect(guest.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  await guest.context().close();

  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  for (const path of [gazette, `${family}/vertalen/fr-BE`]) {
    await stranger.goto(path);
    await expect(stranger.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  }
  await stranger.context().close();
});

test('the signs fit small screens and have no detectable accessibility problems', async ({
  page,
}) => {
  const long = 'Een-lang-woord-zonder-spaties-'.repeat(4);
  const { family, gazette } = await setUp(page, ['Ik ben zes!', long, 'De kat slaapt.']);
  await page.goto(gazette);
  await button(page, 'Vertaal de 3 die nog ontbreken').click();
  await expect(signs(page).getByText('Lees na')).toHaveCount(3);
  await button(page, 'Vraag voorstellen').click();
  const yes = page.getByRole('button', { name: /^Doe maar/ });
  await yes.first().click();
  await expect(page.getByText(', goedgekeurd')).toBeVisible();
  await page.getByText('Zelf verbeteren').click();
  // A sign swings for half a second before it hangs still.
  await page.waitForTimeout(600);
  await fits(page);
  await page.goto(`${family}/vertalen/nl-BE`);
  await expect(signs(page).getByText('Staat al in het Nederlands')).toHaveCount(3);
  await fits(page);
});
