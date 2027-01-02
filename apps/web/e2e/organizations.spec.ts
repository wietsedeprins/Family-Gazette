import { randomUUID } from 'node:crypto';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { fits, mailedLink, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

const newEmail = () => `${randomUUID()}@voorbeeld.be`;
const visitor = async (browser: Browser) =>
  (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();

/** Makes an account and an organization, and ends in its building, which has no site yet. */
async function openBuilding(page: Page): Promise<string> {
  await register(page);
  await page.getByLabel('Een woonzorgorganisatie').check();
  await page.getByLabel(/Naam op de bus/).fill('Huize Linde');
  await page.getByRole('button', { name: 'Hang de bus op' }).click();
  await page.getByRole('link', { name: 'Huize Linde' }).click();
  await expect(page.getByText('Hier staat nog geen huis')).toBeVisible();
  return new URL(page.url()).pathname;
}

async function addSite(page: Page, name: string, city: string, postalCode: string) {
  await page.getByRole('link', { name: 'Huis toevoegen' }).click();
  await page.getByLabel(/Naam van het huis/).fill(name);
  await page.getByLabel('Straat en nummer').fill('Lindelaan 1');
  await page.getByLabel('Postcode').fill(postalCode);
  await page.getByLabel('Gemeente').fill(city);
  await page.getByRole('button', { name: 'Bewaar dit huis' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Wie woont er in ${name}?`);
}

/** Ends on the page of the resident, and answers its path. */
async function addResident(page: Page, name: string, room: string): Promise<string> {
  await page.getByRole('link', { name: 'Bewoner toevoegen' }).click();
  await page.getByLabel(/Naam in de krant/).fill(name);
  await page.getByLabel('Kamer').fill(room);
  await page.getByLabel('Wie vroeg om de krant?').selectOption('De bewoner zelf');
  await page.getByRole('button', { name: 'Zet het raam open' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  return new URL(page.url()).pathname;
}

async function inviteFamily(page: Page, email: string) {
  await page.getByRole('link', { name: 'Familie uitnodigen' }).click();
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByLabel(/Wat zijn zij/).fill('Haar kinderen');
  await page.getByRole('button', { name: 'Verstuur de uitnodiging' }).click();
  await expect(page.getByRole('status')).toHaveText('De uitnodiging is onderweg.');
}

async function makeAccount(page: Page, email: string) {
  await expect(page.getByLabel('E-mailadres')).toHaveValue(email);
  await page.getByLabel('Van').fill('Els Peeters');
  await page.getByLabel(/^Wachtwoord/).fill('een-lang-wachtwoord');
  await page.getByRole('button', { name: 'Post mijn kaart' }).click();
}

test('a family lights a window, decides about printing, and the link can end', async ({
  browser,
  page,
}) => {
  const building = await openBuilding(page);
  await addSite(page, 'Lindehof', 'Gent', '9000');
  const resident = await addResident(page, 'Jeanne', '12');
  await expect(page.getByText('Jeanne vroeg dit zelf')).toBeVisible();
  const email = newEmail();
  await inviteFamily(page, email);
  await page.goto(building);
  await expect(page.getByRole('link', { name: /Jeanne.*Wacht op antwoord/ })).toBeVisible();

  // Someone without an account and without a family comes back to the question each time.
  const els = await visitor(browser);
  const link = await mailedLink(page, email);
  const response = await els.goto(link);
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(els.getByText('Lotte Peeters van Huize Linde vraagt')).toBeVisible();
  await els.getByRole('button', { name: 'Steek het licht aan' }).click();
  await makeAccount(els, email);
  await els.getByRole('button', { name: 'Hang onze bus op' }).click();
  await els.getByLabel(/Naam op de bus/).fill('Familie Dubois');
  await els.getByRole('button', { name: 'Hang de bus op' }).click();
  await expect(els).toHaveURL(link);

  // Nothing is agreed to beforehand.
  await expect(els.getByLabel(/schrijft voor Jeanne/)).not.toBeChecked();
  await expect(els.getByLabel(/mag onze krant afdrukken/)).not.toBeChecked();
  await els.getByRole('button', { name: 'Steek het licht aan' }).click();
  await expect(els.getByText('Vink dit aan als jullie willen meedoen.')).toBeVisible();
  await fits(els);
  await els.getByLabel(/schrijft voor Jeanne/).check();
  await els.getByRole('button', { name: 'Steek het licht aan' }).click();
  await expect(els.getByText('Dankzij jullie brandt hier licht')).toBeVisible();
  await expect(els.getByText('Niet in huis drukken')).toBeVisible();
  await els.getByRole('button', { name: 'Sta afdrukken toe' }).click();
  await expect(els.getByText('Mag in huis gedrukt worden')).toBeVisible();
  await fits(els);
  const linked = els.url();

  // They make the gazette for this resident as for someone in their own street.
  await els.getByRole('link', { name: 'Krant klaarmaken' }).click();
  await expect(els.getByRole('heading', { name: 'Krant voor Jeanne' })).toBeVisible();
  await els.getByRole('link', { name: 'Maak de krant op in de kiosk' }).click();
  await expect(els.getByLabel('Voor wie')).toHaveText('Jeanne');
  await fits(els);

  await page.goto(resident);
  await expect(page.getByRole('heading', { name: 'Familie Dubois' })).toBeVisible();
  await expect(page.getByText('Mag in huis gedrukt worden')).toBeVisible();
  await fits(page);

  // The family reaches this one resident, and not the building.
  await els.goto(building);
  await expect(els.getByText('Hier woont niemand')).toBeVisible();

  await page.getByText('Koppeling stoppen').click();
  await page.getByRole('button', { name: 'Stop de koppeling met Familie Dubois' }).click();
  await expect(page.getByRole('status')).toContainText('De koppeling is gestopt');
  await expect(page.getByText('Vroegere koppelingen (1)')).toBeVisible();
  await els.goto(linked);
  await expect(els.getByText('Hier woont niemand')).toBeVisible();
  await els.context().close();
});

test('saying no needs no account', async ({ browser, page }) => {
  await openBuilding(page);
  await addSite(page, 'Lindehof', 'Gent', '9000');
  const resident = await addResident(page, 'Jeanne', '12');
  const email = newEmail();
  await inviteFamily(page, email);
  const els = await visitor(browser);
  const link = await mailedLink(page, email);
  await els.goto(link);
  await els.getByRole('button', { name: 'Nee, liever niet' }).click();
  await expect(els.getByText('Er is niets gekoppeld')).toBeVisible();
  await els.goto(link);
  await expect(els.getByText('Deze uitnodiging werkt niet')).toBeVisible();
  await els.context().close();
  await page.goto(resident);
  await expect(page.getByText('Wil liever niet meedoen')).toBeVisible();
  await page.getByRole('button', { name: `Uitnodiging van ${email} opruimen` }).click();
  await expect(page.getByText(email)).toHaveCount(0);
});

test('a colleague only sees the residents of their own site', async ({ browser, page }) => {
  const building = await openBuilding(page);
  await addSite(page, 'Lindehof', 'Gent', '9000');
  await addResident(page, 'Jeanne', '12');
  await page.goto(building);
  await addSite(page, 'Ter Beke', 'Aalst', '9300');
  const simone = await addResident(page, 'Simone', '3');

  await page.goto(building);
  await page.getByRole('link', { name: 'Collega uitnodigen' }).click();
  const email = newEmail();
  await page.getByLabel('E-mailadres').fill(email);
  await page.getByRole('button', { name: 'Verstuur de uitnodiging' }).click();
  await expect(page.getByText('toegang tot minstens één huis')).toBeVisible();
  await page.getByLabel('Lindehof').selectOption('Ziet de bewoners');
  await page.getByRole('button', { name: 'Verstuur de uitnodiging' }).click();
  await expect(page.getByRole('status')).toHaveText('De uitnodiging is onderweg.');

  const els = await visitor(browser);
  await els.goto(await mailedLink(page, email));
  await expect(els.getByText('in Lindehof')).toBeVisible();
  await fits(els);
  await els.getByRole('button', { name: 'Ik kom erbij' }).click();
  await makeAccount(els, email);
  await expect(els).toHaveURL(building);
  await expect(els.getByRole('link', { name: /Jeanne/ })).toBeVisible();
  await expect(els.getByText('Ter Beke')).toHaveCount(0);
  await expect(els.getByRole('link', { name: 'Bewoner toevoegen' })).toHaveCount(0);
  await els.getByRole('link', { name: /Jeanne/ }).click();
  await expect(els.getByText('Genoteerd door Lotte Peeters')).toBeVisible();
  await expect(els.getByRole('link', { name: 'Familie uitnodigen' })).toHaveCount(0);
  const closed = ['instellingen', 'huizen/nieuw', 'bewoners/nieuw', 'balie/uitnodigen'];
  for (const path of [simone, ...closed.map((name) => `${building}/${name}`)]) {
    await els.goto(path);
    await expect(els.getByText('Hier woont niemand'), path).toBeVisible();
    await expect(els.getByText('Simone')).toHaveCount(0);
  }

  // Another site, and the change counts at once.
  await page.reload();
  await page.getByRole('link', { name: 'Toegang wijzigen: Els Peeters' }).click();
  await page.getByLabel('Lindehof').selectOption('Geen toegang');
  await page.getByLabel('Ter Beke').selectOption('Beheert de bewoners en hun families');
  await page.getByRole('button', { name: 'Bewaar deze toegang' }).click();
  await expect(page.getByText('Beheert Ter Beke')).toBeVisible();
  await els.goto(simone);
  await expect(els.getByRole('link', { name: 'Familie uitnodigen' })).toBeVisible();
  await els.goto(building);
  await expect(els.getByText('Jeanne')).toHaveCount(0);
  await els.context().close();
});

test('a resident moves, leaves, and comes back with a new consent', async ({ page }) => {
  const building = await openBuilding(page);
  await addSite(page, 'Lindehof', 'Gent', '9000');
  await page.getByRole('link', { name: 'Bewoner toevoegen' }).click();
  await page.getByLabel(/Naam in de krant/).fill('Jeanne');
  await page.getByRole('button', { name: 'Zet het raam open' }).click();
  await expect(page.getByText('Zonder die toestemming kan het niet')).toBeVisible();
  await expect(page.getByLabel(/Naam in de krant/)).toHaveValue('Jeanne');
  await page.goto(building);
  const resident = await addResident(page, 'Jeanne', '12');
  await page.goto(building);
  await addSite(page, 'Ter Beke', 'Aalst', '9300');

  await page.goto(`${resident}/aanpassen`);
  await page.getByLabel('Huis').selectOption('Ter Beke');
  await page.getByLabel('Kamer').fill('5');
  await page.getByRole('button', { name: 'Bewaar dit' }).click();
  await expect(page.getByText('Ter Beke, kamer 5')).toBeVisible();

  await page.goto(`${resident}/aanpassen`);
  await page.getByText('Sluit het raam van Jeanne').click();
  await page.getByRole('button', { name: 'Ja, sluit dit raam' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wie woont er in Ter Beke?');
  await page.getByText('Wonen hier niet meer (1)').click();
  await page.getByRole('link', { name: 'Jeanne' }).click();
  await page.getByRole('button', { name: 'Zet het raam weer open' }).click();
  await expect(page.getByText('Zonder die toestemming kan het niet')).toBeVisible();
  await page
    .getByLabel('Wie vroeg om de krant?')
    .selectOption('Iemand die in naam van de bewoner spreekt');
  await page.getByRole('button', { name: 'Zet het raam weer open' }).click();
  await expect(page.getByText('Een vertegenwoordiger van Jeanne vroeg dit')).toBeVisible();
});

test('an empty site can close and open again, and the details can change', async ({ page }) => {
  const building = await openBuilding(page);
  await addSite(page, 'Lindehof', 'Gent', '9000');
  await page.getByRole('link', { name: 'Lindehof aanpassen' }).click();
  await page.getByRole('button', { name: 'Sluit Lindehof' }).click();
  await expect(page.getByText('Lindehof is gesloten.')).toBeVisible();
  await page.getByRole('button', { name: 'Lindehof weer openen' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wie woont er in Lindehof?');
  await page.getByRole('link', { name: 'Gegevens van Huize Linde' }).click();
  await page.getByLabel(/^Naam/).fill('Huize Linde en Beuk');
  await page.getByLabel('E-mailadres voor facturen').fill('geen adres');
  await page.getByRole('button', { name: 'Bewaar deze gegevens' }).click();
  await expect(page.getByText('of laat dit leeg')).toBeVisible();
  await page.getByLabel('E-mailadres voor facturen').fill('');
  await page.getByRole('button', { name: 'Bewaar deze gegevens' }).click();
  await expect(page).toHaveURL(building);
  await expect(page.getByText('Gegevens van Huize Linde en Beuk')).toBeVisible();

  // The only owner cannot walk away.
  await page.getByRole('link', { name: /Toegang wijzigen/ }).click();
  await page.getByText('Verlaat deze organisatie').click();
  await page.getByRole('button', { name: 'Ja, stop de toegang' }).click();
  await expect(page.getByText('heeft altijd een eigenaar nodig')).toBeVisible();
});

test('the building fits small screens and has no detectable accessibility problems', async ({
  page,
}) => {
  const building = await openBuilding(page);
  await fits(page);
  await addSite(page, 'Residentie Vandenbrouckelindenhof', 'Sint-Genesius-Rode', '1640');
  const site = new URL(page.url()).searchParams.get('huis');
  const resident = await addResident(page, 'Maria-Magdalena Vandenbroucke-Van den Abeele', '101B');
  await inviteFamily(page, newEmail());
  await fits(page);
  const pages = [
    '',
    '/instellingen',
    '/huizen/nieuw',
    `/huizen/${site}`,
    '/bewoners/nieuw',
    '/balie/uitnodigen',
  ].map((path) => building + path);
  for (const path of [...pages, `${resident}/aanpassen`, `${resident}/uitnodigen`]) {
    await page.goto(path);
    await fits(page);
  }
});
