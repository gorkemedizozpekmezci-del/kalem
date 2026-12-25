import { expect, test, type Page } from '@playwright/test';
import type { Language } from '../src/domain/quote';
import { demoBackup, ENGLISH_ID, TODAY, TURKISH_ID } from './demo';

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
