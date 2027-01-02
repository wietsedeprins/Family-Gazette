import { expect, type Page, test } from '@playwright/test';
import { button, drawn, link, makeGazette, pages, setUp } from './gazette';
import { fits, newAddress, register } from './visitor';

test.beforeEach(({ context }) => context.setExtraHTTPHeaders(newAddress()));

type Send = Awaited<ReturnType<typeof setUp>>['send'];

/** Hangs a photo of this shape on the line, with a few words. */
async function hangPhoto(page: Page, send: Send, family: string, [width, height]: number[]) {
  const clip = { x: 0, y: 0, width: width ?? 1, height: height ?? 1 };
  const buffer = await page.screenshot({ type: 'jpeg', clip });
  const upload = (await send(`${family}/media`, {
    filename: 'foto.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: buffer.length,
  })) as unknown as { mediaId: string; uploadUrl: string; headers: Record<string, string> };
  const { mediaId, uploadUrl, headers } = upload;
  expect((await page.request.put(uploadUrl, { data: buffer, headers })).ok()).toBe(true);
  // Asking again changes nothing, and tells how far the photo is.
  await expect
    .poll(async () => send(`/media/${mediaId}/complete`), drawn)
    .toMatchObject({ status: 'ready' });
  const body = `Een foto van ${width} bij ${height}.`;
  const { id } = await send(`${family}/messages`, { body, mediaIds: [mediaId] });
  await send(`/messages/${id}/submit`);
}

/** All narrower than the smallest screen in these tests. */
const shapes = [
  [360, 270],
  [270, 360],
  [320, 320],
  [380, 200],
  [240, 320],
  [360, 240],
  [240, 360],
];

test('a page with whole photos gets another arrangement, and the gazette can take over again', async ({
  page,
  browser,
}) => {
  test.slow();
  const { family, kiosk, send } = await setUp(page, []);
  for (const shape of shapes) await hangPhoto(page, send, family, shape);
  await makeGazette(page, kiosk);
  const proof = page.url();

  await link(page, 'Wissel hoe een bladzijde hangt').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Hoe hangt bladzijde \d\?$/);
  await expect(page.getByText('De krant koos zelf deze indeling.')).toBeVisible();
  const wall = page.url();
  const first = await page.getByRole('radio', { checked: true }).getAttribute('value');
  const large = page.getByRole('img', { name: /^Bladzijde \d,/ });

  // Every photo keeps its own shape, in every arrangement.
  const options = page.getByRole('radio');
  expect(await options.count()).toBeGreaterThan(1);
  for (const option of await options.all()) {
    await option.check();
    const sizes = await large
      .locator('image')
      .evaluateAll((all) =>
        all.map((one) => Number(one.getAttribute('width')) / Number(one.getAttribute('height'))),
      );
    for (const ratio of sizes) {
      const nearest = Math.min(...shapes.map(([w = 1, h = 1]) => Math.abs(w / h - ratio)));
      expect(nearest).toBeLessThan(0.01);
    }
  }
  await expect(page.getByText(/foto.* staa[nt] er volledig op\.$/)).toBeVisible();
  await fits(page);

  // With the arrow keys too: the cards are radio buttons.
  await page.locator(`input[value="${first}"]`).focus();
  await page.keyboard.press('ArrowDown');
  const other = await page.getByRole('radio', { checked: true }).getAttribute('value');
  expect(other).not.toBe(first);
  await button(page, 'Zo is het goed').click();
  await expect(button(page, 'Keur de krant goed')).toBeVisible(drawn);
  expect(page.url()).not.toBe(proof);

  // From the page itself, when it is open.
  const number = Number(/bladzijde\/(\d+)/.exec(wall)?.[1]);
  await pages(page)
    .getByRole('button', { name: new RegExp(`^Bladzijde ${number},`) })
    .click();
  await link(page, 'Wissel de indeling').click();
  await expect(page.locator(`input[value="${other}"]`)).toBeChecked();
  await expect(page.getByText('Deze indeling koos iemand van jullie.')).toBeVisible();
  const arranged = page.url();
  await button(page, 'Laat de krant kiezen').click();
  await expect(button(page, 'Keur de krant goed')).toBeVisible(drawn);
  await link(page, 'Wissel hoe een bladzijde hangt').click();
  await expect(page.locator(`input[value="${first}"]`)).toBeChecked();

  // The version before is not for changing any more, and strangers find nothing.
  await page.goto(arranged);
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/Hoe hangt/);
  const stranger = await (await browser.newContext({ extraHTTPHeaders: newAddress() })).newPage();
  await register(stranger);
  await stranger.goto(wall);
  await expect(stranger.getByRole('heading', { name: 'Hier woont niemand' })).toBeVisible();
  await stranger.context().close();
});
