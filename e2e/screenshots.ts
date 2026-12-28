import { expect, test, type Page } from '@playwright/test';
import type { Language } from '../src/domain/quote';
import { pathToFileURL } from 'node:url';
import { chooseBackup, chooseOutput, download } from './actions';
import {
  CLIENT_ID,
  demoBackup,
  ENGLISH_ID,
  FINISHED_NUMBER,
  PACKAGED_ID,
  REVISED_IDS,
  TODAY,
  TURKISH_ID,
} from './demo';

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });

async function openDemo(page: Page, language: Language, hash: string) {
  // After the backup was made, or the app would remind of the next one.
  await page.clock.setFixedTime(`${TODAY}T10:00:00.000Z`);
  await page.goto('/');
  await chooseBackup(page, 'Import');
  await page.locator('input[type=file]').setInputFiles({
    name: 'demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(demoBackup(language)),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('row')).toHaveCount(8);
  await page.goto(`/${hash}`);
  await page.reload(); // Without the notice about the import.
}
const save = (page: Page, name: string) => page.screenshot({ path: `docs/${name}.png` });

test('list', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 780 });
  await openDemo(page, 'en', '#/');
  await page.getByRole('button', { name: 'Patient portal roadmap' }).click();
  await page.mouse.move(0, 0);
  await save(page, 'list');
});

test('editor', async ({ page }) => {
  await openDemo(page, 'en', `#/quote/${ENGLISH_ID}`);
  await expect(page.locator('section .doc-page').first()).toBeVisible();
  await page.getByRole('heading', { name: 'Line items' }).evaluate((heading) => {
    window.scrollTo(0, heading.getBoundingClientRect().top + window.scrollY - 125);
  });
  await save(page, 'editor');
});

test('hidden margin, in Turkish', async ({ page }) => {
  await openDemo(page, 'tr', `#/quote/${TURKISH_ID}`);
  await page.getByRole('button', { name: 'Maliyetleri gizle' }).click();
  await expect(page.locator('section .doc-page').first()).toBeVisible();
  await page.mouse.move(0, 0);
  await save(page, 'hidden-margin-tr');
});

test('overview', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1120 });
  await openDemo(page, 'en', '#/overview');
  await page.locator('main button[aria-pressed]').first().click();
  await expect(page.getByText('Overlapping weeks')).toBeVisible();
  await page.mouse.move(0, 0);
  await save(page, 'overview');
});

test('negotiation desk', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openDemo(page, 'en', `#/quote/${ENGLISH_ID}`);
  await page.getByRole('button', { name: 'Summary & Margin' }).click();
  await page.getByRole('button', { name: 'Negotiation desk' }).click();
  await page.getByRole('dialog').getByLabel('Discount (%)').fill('15');
  await expect(page.getByRole('button', { name: /^Make optional/ }).first()).toBeVisible();
  await save(page, 'negotiation');
});

test('presentation', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openDemo(page, 'en', `#/quote/${ENGLISH_ID}`);
  await chooseOutput(page, 'Presentation');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox').first().check();
  await dialog.getByRole('heading', { name: 'Optional items' }).evaluate((heading) => {
    heading.scrollIntoView();
    heading.closest('.overflow-y-auto')?.scrollBy(0, -24);
  });
  await save(page, 'presentation');
});

test('packages', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openDemo(page, 'en', `#/quote/${PACKAGED_ID}`);
  await chooseOutput(page, 'Presentation');
  await expect(page.getByRole('dialog')).toContainText('Recommended');
  await page.mouse.move(0, 0);
  await save(page, 'packages');
});

test('scorecard', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openDemo(page, 'en', `#/job/${FINISHED_NUMBER}`);
  await expect(page.getByRole('heading', { name: 'Project scorecard' })).toBeVisible();
  await save(page, 'scorecard');
});

test('hourly rate', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openDemo(page, 'en', '#/library/rate');
  await expect(page.getByText('Suggested rate (excl. VAT)')).toBeVisible();
  await save(page, 'hourly-rate');
});

test('coach', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 780 });
  await openDemo(page, 'en', `#/quote/${PACKAGED_ID}`);
  await expect(page.locator('section .doc-page').first()).toBeVisible();
  await page.getByRole('button', { name: /^\d tips?$/ }).click();
  await page.mouse.move(0, 0);
  await save(page, 'coach');
});

test('comparison', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1120 });
  await openDemo(page, 'en', `#/compare/${REVISED_IDS.join('/')}`);
  await expect(page.getByRole('heading', { name: 'Totals' })).toBeVisible();
  await save(page, 'comparison');
});

test('library', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openDemo(page, 'en', '#/library/catalog');
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  await save(page, 'library');
});

test('client page', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openDemo(page, 'en', `#/client/${CLIENT_ID}`);
  await expect(page.getByRole('heading', { name: 'Account (incl. VAT)' })).toBeVisible();
  await save(page, 'client');
});

test('command palette', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openDemo(page, 'en', '#/overview');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('dialog').getByRole('combobox').fill('app');
  await expect(page.getByRole('dialog').getByRole('option').first()).toBeVisible();
  await save(page, 'palette');
});

test('reports', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openDemo(page, 'en', '#/overview');
  await page.getByRole('button', { name: 'Download report' }).click();
  await expect(page.getByRole('dialog')).toContainText('Rows:');
  await page.mouse.move(0, 0);
  await save(page, 'reports');
});

test('signature', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openDemo(page, 'en', '#/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Draw signature' }).click();
  const area = page.getByRole('img', { name: 'Drawing area for the signature' });
  const box = await area.boundingBox();
  if (!box) throw new Error('There is no drawing area');
  // An invented scribble: loops that get smaller, and a line below them.
  const loops = Array.from({ length: 90 }, (_, index) => {
    const part = index / 89;
    const turn = part * Math.PI * 9;
    const height = 0.26 * (1 - part * 0.75);
    return [0.24 + part * 0.45 + 0.035 * Math.sin(turn), 0.45 - height * Math.cos(turn)] as const;
  });
  const lines = [
    loops,
    [
      [0.22, 0.8],
      [0.45, 0.74],
      [0.78, 0.7],
    ],
  ] as const;
  for (const points of lines) {
    for (const [index, [x, y]] of points.entries()) {
      await page.mouse.move(box.x + x * box.width, box.y + y * box.height);
      if (index === 0) await page.mouse.down();
    }
    await page.mouse.up();
  }
  await save(page, 'signature');
});

test('file for the client, on a phone', async ({ page }) => {
  await openDemo(page, 'en', `#/quote/${ENGLISH_ID}`);
  const file = await download(page, async () => {
    await chooseOutput(page, 'Download interactive HTML');
    await page.getByRole('dialog').getByRole('button', { name: 'Download' }).click();
  });
  const path = test.info().outputPath('q.html');
  await file.saveAs(path);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(pathToFileURL(path).href);
  await page.getByRole('checkbox').first().check();
  await page.getByRole('heading', { name: 'Optional items' }).evaluate((heading) => {
    window.scrollTo(0, heading.getBoundingClientRect().top + window.scrollY - 20);
  });
  await save(page, 'client-file');
});

test('the three designs', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await openDemo(page, 'en', `#/quote/${ENGLISH_ID}`);
  const sheets: string[] = [];
  for (const design of ['Classic', 'Minimal', 'Corporate']) {
    await page.getByRole('radio', { name: design }).check();
    const sheet = page.locator('section .doc-page').first();
    await expect(sheet).toHaveAttribute('data-design', design.toLowerCase());
    sheets.push((await sheet.screenshot()).toString('base64'));
  }
  // Side by side on a plain page.
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.setContent(
    `<body style="margin:0;padding:24px;display:flex;gap:24px;background:#e2e8f0">${sheets
      .map((data) => `<img src="data:image/png;base64,${data}" style="width:448px">`)
      .join('')}</body>`,
  );
  await save(page, 'designs');
});
