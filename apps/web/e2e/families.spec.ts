import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { fits, newAddress, register } from './visitor';

const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

/** Makes an account and a family, and ends in the street of that family. */
async function openStreet(page: Page, name = 'Familie Peeters'): Promise<string> {
  await register(page);
  await page.getByLabel(/Naam op de bus/).fill(name);
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`De straat van ${name}`);
  return new URL(page.url()).pathname;
}

async function addOma(page: Page) {
  await page.getByRole('link', { name: 'Nieuw adres' }).click();
  await page.getByLabel(/Naam in de krant/).fill('Oma Jeanne');
  await page.getByLabel('Straat en nummer').fill('Lindestraat 12');
  await page.getByLabel('Postcode').fill('9000');
  await page.getByLabel('Gemeente').fill('Gent');
  await page.getByRole('button', { name: 'Bewaar dit adres' }).click();
  await expect(page.getByRole('heading', { name: 'Oma Jeanne' })).toBeVisible();
}

async function invite(page: Page, email: string, role: string) {
  await page.getByRole('link', { name: 'Iemand uitnodigen' }).click();
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel(role).check();
  await page.getByRole('button', { name: 'Verstuur de uitnodiging' }).click();
  await expect(page.getByRole('status')).toHaveText('De uitnodiging is onderweg.');
}

/** The newest link that was mailed to this address, as a path on the website. */
async function mailedLink(page: Page, email: string): Promise<string> {
  const search = await page.request.get(`${mailpit}/api/v1/search?query=to:${email}`);
  const { messages } = (await search.json()) as { messages: { ID: string }[] };
  const message = await page.request.get(`${mailpit}/api/v1/message/${messages[0]?.ID}`);
  const { Text } = (await message.json()) as { Text: string };
  return Text.match(/\/uitnodiging\/\S+/)?.[0] ?? '';
}

test('a house in the street: added, changed, and no longer delivered to', async ({ page }) => {
  await openStreet(page);
  await expect(page.getByText('Hier staat nog geen huis')).toBeVisible();
  await addOma(page);
  await expect(page.getByText('Lindestraat 12')).toBeVisible();
  await expect(page.getByText('Nederlands, op papier')).toBeVisible();

  await page.getByRole('link', { name: 'Aanpassen: Oma Jeanne' }).click();
  await expect(page.getByLabel('Straat en nummer')).toHaveValue('Lindestraat 12');
  await page.getByLabel('Taal van de krant').selectOption('Frans');
  await page.getByText('Allebei').click();
  await page.getByRole('button', { name: 'Bewaar dit adres' }).click();
  await expect(page.getByText('Frans, papier en digitaal')).toBeVisible();

  await page.getByRole('link', { name: 'Aanpassen: Oma Jeanne' }).click();
  await page.getByRole('button', { name: 'Niet meer bezorgen' }).click();
  await expect(page.getByRole('heading', { name: 'Oma Jeanne' })).toHaveCount(0);
  await page.getByText('Krijgen de krant niet meer (1)').click();
  await page.getByRole('button', { name: 'Opnieuw bezorgen bij Oma Jeanne' }).click();
  await expect(page.getByRole('heading', { name: 'Oma Jeanne' })).toBeVisible();
});

test('the address form says what is missing and keeps every choice', async ({ page }) => {
  await openStreet(page);
  await page.getByRole('link', { name: 'Nieuw adres' }).click();
  await page.getByLabel('Postcode').fill('90');
  await page.getByLabel('Taal van de krant').selectOption('Duits');
  await page.getByText('Allebei').click();
  await page.getByRole('button', { name: 'Bewaar dit adres' }).click();
  await expect(page.getByText('Vul je naam in')).toHaveCount(0);
  await expect(page.getByText('Vul een naam in')).toBeVisible();
  await expect(page.getByText('Vul de straat en het nummer in.')).toBeVisible();
  await expect(page.getByText('Vul een geldige postcode in.')).toBeVisible();
  await expect(page.getByLabel('Postcode')).toHaveValue('90');
  await expect(page.getByLabel('Taal van de krant')).toHaveValue('de-BE');
  await expect(page.getByLabel('Allebei')).toBeChecked();

  // A digital gazette needs no address at all.
  await page.getByLabel('Postcode').fill('');
  await page.getByLabel(/Naam in de krant/).fill('Tante Rosa');
  await page.getByText('Digitaal').click();
  await page.getByRole('button', { name: 'Bewaar dit adres' }).click();
  await expect(page.getByText('Duits, digitaal')).toBeVisible();
});

test('someone new joins through the e-mail, and sees no addresses', async ({ browser, page }) => {
  const street = await openStreet(page);
  await addOma(page);
  const email = `${randomUUID()}@voorbeeld.be`;
  await invite(page, email, 'Schrijft mee');
  await expect(page.getByText('Uitgenodigd, nog 7 dagen geldig')).toBeVisible();

  const context = await browser.newContext({ extraHTTPHeaders: newAddress() });
  const sofie = await context.newPage();
  const link = await mailedLink(page, email);
  const response = await sofie.goto(link);
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(sofie.getByText('Lotte Peeters nodigt je uit bij Familie Peeters')).toBeVisible();
  await fits(sofie);
  await sofie.getByRole('button', { name: 'Ik schrijf mee' }).click();
  await expect(sofie.getByLabel('E-mailadres')).toHaveValue(email);
  await sofie.getByLabel('Van').fill('Sofie');
  await sofie.getByLabel(/^Wachtwoord/).fill('een-lang-wachtwoord');
  await sofie.getByRole('button', { name: 'Post mijn kaart' }).click();
  await expect(sofie).toHaveURL(street);
  await expect(sofie.getByText('Jij schrijft mee.')).toBeVisible();
  await expect(sofie.getByText('Lindestraat 12')).toHaveCount(0);
  await expect(sofie.getByRole('link', { name: 'Iemand uitnodigen' })).toHaveCount(0);
  await sofie.goto(`${street}/adressen/nieuw`);
  await expect(sofie.getByText('Hier woont niemand')).toBeVisible();

  // The link worked once.
  await sofie.goto(link);
  await expect(sofie.getByText('Deze uitnodiging werkt niet')).toBeVisible();

  // Lotte gives her another role, and she leaves.
  await page.reload();
  await page.getByRole('link', { name: 'Rol wijzigen: Sofie' }).click();
  await page.getByLabel(/Stelt mee samen/).check();
  await page.getByRole('button', { name: 'Bewaar deze rol' }).click();
  // The form names the roles too, so first wait until the street is back.
  await expect(page).toHaveURL(`${street}#redactie`);
  await expect(page.getByText('Stelt mee samen')).toBeVisible();
  await sofie.goto(street);
  await expect(sofie.getByText('Lindestraat 12')).toBeVisible();
  await sofie.getByRole('link', { name: 'Familie verlaten' }).click();
  await sofie.getByRole('button', { name: 'Verlaat deze familie' }).click();
  await expect(sofie).toHaveURL('/families');
  await sofie.goto(street);
  await expect(sofie.getByText('Hier woont niemand')).toBeVisible();
  await context.close();
});

test('an invitation only works for the address it was sent to', async ({ browser, page }) => {
  await openStreet(page);
  const email = `${randomUUID()}@voorbeeld.be`;
  await invite(page, email, 'Leest alleen mee');
  const old = await mailedLink(page, email);
  await page.getByRole('button', { name: `Uitnodiging opnieuw sturen naar ${email}` }).click();
  await expect.poll(() => mailedLink(page, email)).not.toBe(old);
  const link = await mailedLink(page, email);

  const other = await browser.newPage({ extraHTTPHeaders: newAddress() });
  const otherEmail = await register(other);
  await other.goto(old);
  await expect(other.getByText('Deze uitnodiging werkt niet')).toBeVisible();
  await other.goto(link);
  await expect(other.getByText(`jij bent ingelogd als ${otherEmail}`)).toBeVisible();
  await other.getByRole('button', { name: 'Ga verder met een ander account' }).click();
  await expect(other.getByRole('button', { name: 'Ik lees mee' })).toBeVisible();

  await page.getByRole('button', { name: `Uitnodiging intrekken van ${email}` }).click();
  await expect(page.getByRole('status')).toContainText('ingetrokken');
  await other.goto(link);
  await expect(other.getByText('Deze uitnodiging werkt niet')).toBeVisible();
  await other.close();
});

test('family settings: a new name, a pause, and closing without losing anything', async ({
  page,
}) => {
  const street = await openStreet(page);
  await addOma(page);
  await page.goto(`${street}/instellingen`);
  await page.getByLabel(/Naam van de familie/).fill('Familie Peeters-Maes');
  await page.getByRole('button', { name: 'Bewaar de naam' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Familie Peeters-Maes');

  await page.goto(`${street}/instellingen`);
  await page.getByRole('button', { name: 'Zet de krant stil' }).click();
  await expect(page.getByText('De krant staat even stil')).toBeVisible();
  await page.goto(`${street}/instellingen`);
  await page.getByRole('button', { name: 'Hef Familie Peeters-Maes op' }).click();
  await expect(page).toHaveURL('/families');
  await page.getByText('Opgeheven families').click();
  await page.getByRole('link', { name: 'Familie Peeters-Maes' }).click();
  await expect(page.getByRole('link', { name: 'Nieuw adres' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open de straat weer' }).click();
  await expect(page.getByRole('link', { name: 'Nieuw adres' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Oma Jeanne' })).toBeVisible();

  // The only admin cannot walk away.
  await page.getByRole('link', { name: /Rol wijzigen/ }).click();
  await page.getByRole('button', { name: 'Verlaat deze familie' }).click();
  await expect(page.getByText('heeft altijd een beheerder nodig')).toBeVisible();
});

test('another family is out of reach', async ({ browser, page }) => {
  const street = await openStreet(page);
  await addOma(page);
  const recipient = await page
    .getByRole('link', { name: 'Aanpassen: Oma Jeanne' })
    .getAttribute('href');
  const other = await browser.newPage({ extraHTTPHeaders: newAddress() });
  const otherStreet = await openStreet(other, 'Familie Janssens');
  const ownPage = `${otherStreet}/adressen/${recipient?.split('/').pop()}`;
  for (const path of [street, `${street}/instellingen`, recipient ?? '', ownPage]) {
    await other.goto(path);
    await expect(other.getByText('Hier woont niemand')).toBeVisible();
    await expect(other.getByText('Jeanne')).toHaveCount(0);
  }
  await other.close();
});

test('the street fits small screens and has no detectable accessibility problems', async ({
  page,
}) => {
  const street = await openStreet(page, 'Familie Vandenbroucke-Van den Abeele');
  await addOma(page);
  await invite(page, `${randomUUID()}@voorbeeld.be`, 'Leest alleen mee');
  await fits(page);
  for (const path of ['adressen/nieuw', 'uitnodigen', 'instellingen']) {
    await page.goto(`${street}/${path}`);
    await fits(page);
  }
});
