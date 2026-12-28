import { expect, type Page } from '@playwright/test';
import { importQuote, openLines } from './actions';
import { shortQuote } from './fixtures';
import { test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });

async function explore(page: Page) {
  await page.goto('/');
  await button(page, 'Explore with sample data').click();
  await expect(page.getByRole('row')).toHaveCount(6);
}

async function openDraft(page: Page) {
  await page.goto('/#/quote/sample-quote-4-r1');
  await expect(page.getByLabel('Quote title')).toHaveValue('Online shop for a bookstore');
}

async function clearSamples(page: Page) {
  await button(page, 'Clear sample data').click();
  await button(page, 'Delete samples').click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('samples can be explored and cleared, and leave no trace', async ({ page }) => {
  await explore(page);
  await row(page, 'Patient portal roadmap').getByRole('button').click();
  await button(page, 'Compare revisions').click();
  await expect(page.getByRole('heading', { level: 1, name: /Compare/ })).toBeVisible();
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByText('Profit of approved quotes')).toBeVisible();
  await expect(page.getByText('Sample data is on.')).toBeVisible();

  await page.reload();
  await clearSamples(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Quotes' }).click();
  await expect(page.getByRole('heading', { name: 'Prepare your first quote' })).toBeVisible();
  await expect(page.getByText('Sample data is on.')).toBeHidden();
});

test('clearing samples keeps own quotes, and edited samples unless they are ticked', async ({
  page,
}) => {
  await explore(page);
  await importQuote(page, shortQuote);
  await openDraft(page);
  await page.getByLabel('Quote title').fill('My own work');
  await button(page, 'Back to quotes').click();
  await expect(row(page, 'My own work')).toBeVisible();

  // The own quote is old and in no backup, and that comes first.
  await button(page, 'Not now').click();
  await button(page, 'Clear sample data').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('4 quotes');
  await expect(dialog.getByRole('checkbox', { name: /My own work/ })).not.toBeChecked();
  await button(page, 'Delete samples').click();
  await expect(page.getByRole('row')).toHaveCount(3);
  await expect(row(page, 'My own work')).toBeVisible();
  await expect(row(page, shortQuote.title)).toBeVisible();
});

test('an edited sample can be cleared as well', async ({ page }) => {
  await explore(page);
  await button(page, 'Mobile ordering app design').click();
  await button(page, 'Mark as approved').click();
  // This one has packages, so it asks which of them was accepted.
  await page
    .getByRole('dialog')
    .getByRole('radio', { name: /Complete/ })
    .check();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as approved' }).click();
  await expect(row(page, 'Mobile ordering app design')).toContainText('Approved');
  await button(page, 'Clear sample data').click();
  await page.getByRole('checkbox', { name: /Mobile ordering/ }).check();
  await button(page, 'Delete samples').click();
  await expect(page.getByRole('heading', { name: 'Prepare your first quote' })).toBeVisible();
});

test('the language switch is at hand, is remembered and leaves quotes alone', async ({ page }) => {
  await explore(page);
  await openDraft(page);
  await page.getByLabel('Quote title').fill('Typed before the switch');
  await button(page, 'TR Türkçe').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(page.getByLabel('Teklif başlığı')).toHaveValue('Typed before the switch');
  await expect(page.getByLabel('Belge dili')).toHaveValue('en');
  await expect(page.locator('.doc-page').first()).toContainText('Valid until');

  await page.reload();
  await expect(page.getByLabel('Teklif başlığı')).toHaveValue('Typed before the switch');
  await expect(button(page, 'TR Türkçe')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'EN English').click();
  await expect(page.getByLabel('Quote title')).toBeVisible();
});

test('a loss is named, and hidden with the margin', async ({ page }) => {
  await explore(page);
  await openDraft(page);
  await openLines(page);
  await page
    .getByLabel(/^Internal unit cost/)
    .first()
    .fill('99999');
  await button(page, 'Summary & Margin').click();
  const cost = page.getByText('Internal cost', { exact: true });
  await expect(page.getByText('Loss', { exact: true })).toBeVisible();
  await expect(page.getByText('Profit', { exact: true })).toHaveCount(0);
  await expect(cost).toBeVisible();
  await button(page, 'Hide costs').click();
  await expect(page.getByRole('heading', { name: 'Totals' })).toBeVisible();
  await expect(page.getByText('Loss', { exact: true })).toHaveCount(0);
  await expect(cost).toHaveCount(0);
});

test('the font comes with the app, and the document keeps its own', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (request) => {
    if (request.url().startsWith('http')) hosts.add(new URL(request.url()).host);
  });
  await explore(page);
  await openDraft(page);
  const fontOf = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).fontFamily);
  expect(await fontOf('main')).toContain('Plus Jakarta Sans');
  expect(await fontOf('.doc-title')).not.toContain('Jakarta');
  const isLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some(({ status }) => status === 'loaded');
  });
  expect(isLoaded).toBe(true);
  expect(hosts.size).toBe(1);
});
