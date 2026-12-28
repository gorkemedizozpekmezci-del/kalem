import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { DEFAULT_PROFILE } from '../src/domain/profile';
import { MAX_SIGNATURE_DATA_URL_LENGTH, type Quote } from '../src/domain/quote';
import { createWorkspaceBackup } from '../src/domain/backup';
import { EMPTY_WORKSPACE } from '../src/domain/workspace';
import { chooseBackup, chooseOutput, download, importFile } from './actions';
import { compactQuote } from './fixtures';
import { readImages, readPdf } from './pdf';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

/** Wide enough to see both sides of the editor. */
test.use({ viewport: { width: 1440, height: 900 } });

const NOTE = 'It is only a picture and does not replace a qualified electronic signature.';
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const quote: Quote = { ...compactQuote, status: 'draft', showSignatureBlock: true };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' });
const pad = (page: Page) => page.getByRole('dialog', { name: 'Draw signature' });
const area = (page: Page) => pad(page).getByRole('img', { name: 'Drawing area for the signature' });
/** In the preview, not in the copies that are measured and printed. */
const signature = (page: Page) => page.locator('section .doc-page .doc-signature-image');

const start = (page: Page, quotes: Quote[], signatureDataUrl: string | null = PIXEL) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup(
        {
          ...EMPTY_WORKSPACE,
          quotes,
          settings: {
            ...EMPTY_WORKSPACE.settings,
            profile: { ...DEFAULT_PROFILE, signatureDataUrl },
          },
        },
        '2026-01-05T09:00:00.000Z',
      ),
    ),
  );

async function open(page: Page, id = quote.id) {
  await page.goto(`/#/quote/${id}`);
  await expect(page.locator('section .doc-page').first()).toBeVisible();
}

/** The parts of the area, from 0 to 1, that a line goes through. */
async function draw(page: Page, points: [x: number, y: number][]) {
  const box = await area(page).boundingBox();
  if (!box) throw new Error('There is no drawing area');
  const [first, ...rest] = points.map(
    ([x, y]) => [box.x + x * box.width, box.y + y * box.height] as const,
  );
  if (!first) return;
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(...point, { steps: 5 });
  await page.mouse.up();
}

/** How many pixels of the drawing area have ink. */
const inked = (page: Page) =>
  area(page).evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels?.filter((value, index) => index % 4 === 3 && value > 0).length;
  });

const sizeOf = (page: Page, name: string) =>
  page
    .getByRole('img', { name })
    .first()
    .evaluate((image: HTMLImageElement) => ({
      ...{ width: image.naturalWidth, height: image.naturalHeight },
      ...{ length: image.src.length, type: image.src.slice(0, image.src.indexOf(';')) },
    }));

test('a signature is drawn once, and is in a quote only when it is added', async ({ page }) => {
  await start(page, [quote], null);
  await open(page);
  await expect(page.getByText(NOTE)).toBeVisible();
  await button(page, 'Create a signature in Settings').click();
  await expect(button(page, 'Draw signature')).toBeFocused();
  await expect(settings(page).getByText(NOTE)).toBeVisible();
  await button(page, 'Draw signature').click();

  for (const name of ['Undo last line', 'Clear', 'Use this signature']) {
    await expect(button(page, name)).toBeDisabled();
  }
  await draw(page, [
    [0.2, 0.6],
    [0.3, 0.2],
    [0.4, 0.7],
  ]);
  const one = await inked(page);
  expect(one).toBeGreaterThan(100);
  await draw(page, [
    [0.5, 0.5],
    [0.8, 0.5],
  ]);
  expect(await inked(page)).toBeGreaterThan(one ?? 0);
  await button(page, 'Undo last line').click();
  // Smoothed edges are not always the same to the pixel.
  expect(Math.abs(((await inked(page)) ?? 0) / (one ?? 0) - 1)).toBeLessThan(0.02);
  await button(page, 'Clear').click();
  expect(await inked(page)).toBe(0);
  await expect(button(page, 'Use this signature')).toBeDisabled();

  await draw(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  await button(page, 'Use this signature').click();
  await expect(pad(page)).toHaveCount(0);
  await expect(button(page, 'Draw signature')).toBeFocused();
  // Only the line itself: the empty space around it is cut off.
  const drawn = await sizeOf(page, 'Saved signature or stamp');
  expect(drawn.type).toBe('data:image/png');
  expect(drawn.width).toBe(800);
  expect(drawn.height).toBeLessThan(40);
  expect(drawn.length).toBeLessThanOrEqual(MAX_SIGNATURE_DATA_URL_LENGTH);
  await button(page, 'Save').click();

  await expect(signature(page)).toHaveCount(0);
  await button(page, 'Add my signature').click();
  await expect(signature(page)).toHaveCount(1);
  await expect(button(page, 'Remove signature')).toBeFocused();
  await button(page, 'Remove signature').click();
  await expect(signature(page)).toHaveCount(0);

  // Without the block, nothing of it is left in the quote.
  await button(page, 'Add my signature').click();
  await page.getByLabel('Show signature block').uncheck();
  await expect(signature(page)).toHaveCount(0);
  await expect(page.getByText(NOTE)).toHaveCount(0);
  await page.getByLabel('Show signature block').check();
  await expect(signature(page)).toHaveCount(0);
  await expect(button(page, 'Add my signature')).toBeVisible();
});

test('an uploaded picture is made small enough, and anything else is refused', async ({ page }) => {
  await page.goto('/');
  // As hard to compress as pictures get.
  const noise = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [1600, 1200];
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas');
    const pixels = context.createImageData(canvas.width, canvas.height);
    for (let index = 0; index < pixels.data.length; index++) {
      pixels.data[index] = index % 4 === 3 ? 255 : Math.random() * 256;
    }
    context.putImageData(pixels, 0, 0);
    return ['image/png', 'image/jpeg'].map((type) => canvas.toDataURL(type).split(',')[1] ?? '');
  });
  await button(page, 'Settings').click();
  const input = settings(page).locator('input[type=file][aria-label="Upload image"]');
  for (const [index, mimeType] of ['image/png', 'image/jpeg'].entries()) {
    const buffer = Buffer.from(noise[index] ?? '', 'base64');
    await input.setInputFiles({ name: 'stamp', mimeType, buffer });
    await expect(settings(page).getByAltText('Saved signature or stamp')).toBeVisible();
    const { width, height, length, type } = await sizeOf(page, 'Saved signature or stamp');
    expect(length).toBeLessThanOrEqual(MAX_SIGNATURE_DATA_URL_LENGTH);
    expect(type).toMatch(/^data:image\/(png|webp|jpeg)$/);
    expect(width / height).toBeCloseTo(4 / 3, 1);
    await button(page, 'Remove signature').click();
  }
  for (const [mimeType, content] of [
    ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['image/png', 'not a picture'],
  ] as const) {
    await input.setInputFiles({ name: 'file', mimeType, buffer: Buffer.from(content) });
    await expect(settings(page).getByRole('alert')).toContainText('could not be opened');
    await expect(settings(page).getByAltText('Saved signature or stamp')).toHaveCount(0);
  }
});

test('drawing works in browsers that do not report the moves between two frames', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(PointerEvent.prototype, 'getCoalescedEvents');
  });
  await start(page, [quote], null);
  expect(await page.evaluate(() => 'getCoalescedEvents' in PointerEvent.prototype)).toBe(false);
  await button(page, 'Settings').click();
  await button(page, 'Draw signature').click();
  await draw(page, [
    [0.2, 0.6],
    [0.8, 0.3],
  ]);
  expect(await inked(page)).toBeGreaterThan(100);
  await button(page, 'Use this signature').click();
  await expect(page.getByRole('img', { name: 'Saved signature or stamp' })).toBeVisible();
});

test('only the document has the signature, and no other quote gets it', async ({ page }) => {
  await start(page, [{ ...quote, signatureDataUrl: PIXEL }]);
  await open(page);
  await expect(signature(page)).toHaveCount(1);

  await chooseOutput(page, 'Download interactive HTML');
  await expect(page.getByRole('dialog')).toContainText('Your signature is not part of this file');
  const file = await download(page, async () => {
    if (!(await page.getByRole('dialog').isVisible())) {
      await chooseOutput(page, 'Download interactive HTML');
    }
    await button(page, 'Download file').click();
  });
  expect(await readFile(await file.path(), 'utf8')).not.toContain(PIXEL);

  await chooseOutput(page, 'Presentation');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').locator(`img[src="${PIXEL}"]`)).toHaveCount(0);
  await button(page, 'Close presentation').click();

  await button(page, 'Mark as sent').click();
  await expect(page.getByRole('dialog')).toContainText('Your signature is in the document.');
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as sent' }).click();
  await expect(signature(page)).toHaveCount(1);
  await expect(button(page, 'Remove signature')).toHaveCount(0);

  await button(page, 'Create a new revision to edit').click();
  await expect(button(page, 'Add my signature')).toBeVisible();
  await expect(signature(page)).toHaveCount(0);
  await button(page, 'Mark as sent').click();
  await expect(page.getByRole('dialog')).toContainText('Your signature is not in the document.');
});

test(
  'the signature is printed without background graphics, on the line of the sender',
  { tag: '@pdf' },
  async ({ page }) => {
    const print = () => page.pdf({ preferCSSPageSize: true, printBackground: false });
    await start(page, [
      { ...quote, signatureDataUrl: PIXEL },
      { ...quote, id: 'unsigned', number: 'TKL-2026-090' },
    ]);
    await open(page, 'unsigned');
    expect((await readImages(await print())).flat()).toEqual([]);
    await open(page);
    const pdf = await print();
    const pages = await readImages(pdf);
    expect(pages.flat()).toHaveLength(1);
    const [image] = pages.at(-1) ?? [];
    if (!image) throw new Error('The signature is not on the last page');
    // It stands between the names and the word below the line, in the half of the sender.
    const { chars } = (await readPdf(pdf)).pages.at(-1) ?? { chars: [] };
    const labels = chars.filter(
      ({ char, runX }, index) => runX !== null && char === 'İ' && chars[index + 1]?.char === 'm',
    );
    const label = labels.at(-1);
    expect(label).toBeDefined();
    expect(image.bottom).toBeLessThanOrEqual((label?.baseline ?? 0) + 8);
    expect(image.top).toBeGreaterThan((label?.baseline ?? 0) - 110);
    expect(image.left).toBeLessThan(((210 / 25.4) * 96) / 2);
  },
);

test('a finger draws and does not scroll, and a second one changes nothing', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be sent real touches');
  const context = await browser.newContext({
    ...{ hasTouch: true, isMobile: true, locale: 'en-GB' },
    viewport: { width: 360, height: 640 },
  });
  const page = await context.newPage();
  await page.goto('/');
  await button(page, 'Settings').tap();
  await button(page, 'Draw signature').tap();
  const box = await area(page).boundingBox();
  if (!box) throw new Error('There is no drawing area');
  const client = await context.newCDPSession(page);
  const at = (id: number, x: number, y: number) => ({
    ...{ id, x: box.x + x * box.width, y: box.y + y * box.height },
  });
  const send = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: ReturnType<typeof at>[],
  ) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', [at(1, 0.5, 0.1)]);
  for (const y of [0.3, 0.5, 0.7, 0.9]) await send('touchMove', [at(1, 0.5, y)]);
  await send('touchStart', [at(1, 0.5, 0.9), at(2, 0.1, 0.1)]);
  await send('touchMove', [at(1, 0.5, 0.9), at(2, 0.1, 0.9)]);
  await send('touchEnd', []);

  expect(await area(page).boundingBox()).toEqual(box);
  await button(page, 'Use this signature').tap();
  // One line from top to bottom, so it is much taller than wide.
  const { width, height } = await sizeOf(page, 'Saved signature or stamp');
  expect(height / width).toBeGreaterThan(8);
  await context.close();
});

test('the signature is part of a backup', async ({ page }) => {
  await start(page, [{ ...quote, signatureDataUrl: PIXEL }]);
  await chooseBackup(page, 'Back up');
  const file = await download(page, async () => {
    if (!(await page.getByRole('dialog').isVisible())) await chooseBackup(page, 'Back up');
    await button(page, 'Download file').click();
  });
  const text = await readFile(await file.path(), 'utf8');
  expect(text.split(PIXEL)).toHaveLength(3);
});

for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 320, height: 640 }],
] as const) {
  test(`drawing and adding a signature meet WCAG 2.2 AA on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await start(page, [{ ...quote, signatureDataUrl: PIXEL }]);
    await page.goto(`/#/quote/${quote.id}`);
    if (device === 'phone') await button(page, 'Edit').click();
    await expect(button(page, 'Remove signature')).toBeVisible();
    await expectAccessible(page, 'signed quote');
    await expectNoSidewaysScroll(page);

    await button(page, 'Settings').click();
    await button(page, 'Draw signature').click();
    await expectAccessible(page, 'empty drawing area');
    await draw(page, [
      [0.2, 0.2],
      [0.8, 0.8],
    ]);
    await expectAccessible(page, 'drawing area');
    await expectNoSidewaysScroll(page);
    // Escape closes the drawing area, and the settings behind it stay.
    await page.keyboard.press('Escape');
    await expect(pad(page)).toHaveCount(0);
    await expect(settings(page)).toBeVisible();
    await expect(button(page, 'Draw signature')).toBeFocused();
  });
}
