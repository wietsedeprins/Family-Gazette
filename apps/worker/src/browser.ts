/// <reference lib="dom" />
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { type Browser, chromium, type Page, type Route } from 'playwright-core';

const resolve = createRequire(import.meta.url).resolve;
const fontPackages: Record<string, string> = Object.fromEntries(
  ['caprasimo', 'nunito-sans', 'noto-emoji'].map((name) => [
    name,
    dirname(resolve(`@fontsource/${name}/package.json`)),
  ]),
);
const contentTypes: Record<string, string> = {
  '.css': 'text/css',
  '.woff2': 'font/woff2',
};

/** Does not exist, and nothing looks it up: every request is answered here. */
const ORIGIN = 'https://edition.invalid';
const TIMEOUT_MS = 180_000;
const MM_PER_INCH = 25.4;
/** Of the pictures of a preview: an A4 page becomes 1190 pixels wide. */
const PICTURE_SCALE = 1.5;

export interface Drawn {
  pdf: Uint8Array;
  /** Pages with a line that is wider than its place, with the message it belongs to. */
  overflow: { page: number; messageId: string | null }[];
}

export interface DrawRequest {
  html: string;
  widthMm: number;
  heightMm: number;
  /** Gives the photo at this path, or undefined when there is none. */
  photo(path: string): Promise<Uint8Array | undefined>;
  /** Called for each page in turn, when pictures are wanted. */
  onPicture?(page: number, png: Uint8Array): Promise<void>;
}

/** Whether the browser that draws the pages is on this computer. */
export const hasBrowser = (executablePath?: string): boolean =>
  existsSync(executablePath ?? chromium.executablePath());

async function font(path: string): Promise<{ body: Buffer; contentType: string } | undefined> {
  const [name = '', ...rest] = normalize(path).split(sep);
  const contentType = contentTypes[extname(path)];
  const folder = fontPackages[name];
  if (!folder || !contentType || rest.includes('..')) return undefined;
  return { body: await readFile(join(folder, ...rest)), contentType };
}

/**
 * Turns one document into a PDF in a browser of its own. That browser runs no scripts and reaches
 * no network: it gets this document, our fonts and the photos of this edition.
 */
export async function draw(request: DrawRequest, executablePath?: string): Promise<Drawn> {
  const browser = await chromium.launch({
    timeout: 30_000,
    ...(executablePath && { executablePath }),
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Drawing took too long.')), TIMEOUT_MS);
    });
    return await Promise.race([drawIn(browser, request), late]);
  } finally {
    clearTimeout(timer);
    await browser.close();
  }
}

async function drawIn(browser: Browser, request: DrawRequest): Promise<Drawn> {
  const { html, widthMm, heightMm, photo, onPicture } = request;
  const context = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: 'block',
    acceptDownloads: false,
    deviceScaleFactor: PICTURE_SCALE,
    viewport: {
      width: Math.ceil((widthMm / MM_PER_INCH) * 96),
      height: Math.ceil((heightMm / MM_PER_INCH) * 96),
    },
  });
  const failures: string[] = [];
  await context.route('**/*', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(1);
    try {
      if (url.origin !== ORIGIN) return await route.abort();
      if (path === '') return await route.fulfill({ body: html, contentType: 'text/html' });
      if (path.startsWith('fonts/')) {
        const file = await font(path.slice('fonts/'.length));
        if (file) return await route.fulfill(file);
      }
      if (path.startsWith('photos/')) {
        const body = await photo(path);
        if (body) {
          return await route.fulfill({ body: Buffer.from(body), contentType: 'image/jpeg' });
        }
      }
      failures.push(path);
      await route.abort();
    } catch {
      failures.push(path);
      await route.abort().catch(() => undefined);
    }
  });

  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT_MS);
  await page.goto(ORIGIN, { waitUntil: 'load' });
  const { overflow, undrawn } = await inspect(page);
  // A page with a hole in it, or in another font, must never pass for a good one.
  if (failures.length > 0 || undrawn > 0) throw new Error('Not everything could be drawn.');
  if (onPicture) {
    const sheets = await page.locator('.sheet').all();
    for (const [index, sheet] of sheets.entries()) {
      await onPicture(index + 1, await sheet.screenshot({ type: 'png', animations: 'disabled' }));
    }
  }
  const pdf = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
    outline: true,
  });
  return { pdf, overflow };
}

/** Playwright's own look at the page; the document itself still runs nothing. */
function inspect(page: Page): Promise<{ overflow: Drawn['overflow']; undrawn: number }> {
  return page.evaluate(async () => {
    const fonts = await document.fonts.ready;
    const broken = [...fonts].filter(({ status }) => status === 'error').length;
    const images = [...document.images].filter(
      ({ complete, naturalWidth }) => !complete || naturalWidth === 0,
    ).length;
    const overflow = [...document.querySelectorAll<HTMLElement>('.line')]
      .filter(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth + 1)
      .map((line) => ({
        page: Number(line.closest<HTMLElement>('.sheet')?.dataset.page),
        messageId: line.closest('article')?.dataset.message ?? null,
      }));
    return { overflow, undrawn: broken + images };
  });
}
