import { expect, test, type Page } from '@playwright/test';
import type { Language } from '../src/domain/quote';
import { pathToFileURL } from 'node:url';
import { download } from './actions';
import { demoBackup, ENGLISH_ID, REVISED_IDS, TODAY, TURKISH_ID } from './demo';

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });

async function openDemo(page: Page, language: Language, hash: string) {
  await page.clock.setFixedTime(`${TODAY}T10:00:00`);
  await page.goto('/');
  await page.getByRole('button', { name: 'Import' }).first().click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(demoBackup(language)),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('row')).toHaveCount(6);
  await page.goto(`/${hash}`);
  await page.reload(); // Without the notice about the import.
}
const save = (page: Page, name: string) => page.screenshot({ path: `docs/${name}.png` });

test('list', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 620 });
  await openDemo(page, 'en', '#/');
  await page.getByRole('button', { name: 'Patient portal roadmap' }).click();
  await page.mouse.move(0, 0);
  await save(page, 'list');
});

test('editor', async ({ page }) => {
  await openDemo(page, 'en', `#/quote/${ENGLISH_ID}`);
  await expect(page.locator('section .doc-page').first()).toBeVisible();
  await page.getByText('Line items', { exact: true }).evaluate((heading) => {
    window.scrollTo(0, heading.getBoundingClientRect().top + window.scrollY - 90);
  });
  await save(page, 'editor');
});

test('hidden margin, in Turkish', async ({ page }) => {
  await openDemo(page, 'tr', `#/quote/${TURKISH_ID}`);
  await page.getByRole('button', { name: 'Marjı gizle' }).click();
  await expect(page.locator('section .doc-page').first()).toBeVisible();
  await page.mouse.move(0, 0);
  await save(page, 'hidden-margin-tr');
});

test('overview', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1120 });
  await openDemo(page, 'en', '#/overview');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await save(page, 'overview');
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

test('file for the client, on a phone', async ({ page }) => {
  await openDemo(page, 'en', `#/quote/${ENGLISH_ID}`);
  const file = await download(page, async () => {
    await page.getByRole('button', { name: 'HTML file' }).click();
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
    await page.getByLabel('Document design').selectOption(design);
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
