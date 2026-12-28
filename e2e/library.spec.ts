import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { chooseBackup, download, importQuote, openLines } from './actions';
import { compactQuote, SECRET_PATTERN, shortQuote } from './fixtures';
import { test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

async function addCatalogItem(page: Page, title: string, currency: string, cost: string) {
  await page.goto('/#/library/catalog');
  await button(page, 'New catalog item').click();
  await dialog(page).getByLabel('Line item').fill(title);
  await dialog(page).getByLabel('Currency').selectOption(currency);
  await dialog(page).getByLabel(`Unit price (${currency})`).fill('1200');
  await dialog(page).getByLabel(`Internal unit cost (${currency})`).fill(cost);
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(button(page, title)).toBeVisible();
}

test('a client goes from a quote to the library and into the next quote', async ({ page }) => {
  await importQuote(page, compactQuote);
  await page.goto(`/#/quote/${compactQuote.id}`);
  await button(page, 'Save to library').click();
  await expect(page.getByRole('status')).toContainText('was saved to the library');
  await button(page, 'Save to library').click();
  await expect(page.getByRole('status')).toContainText('already in the library');

  // Saving a changed client asks first; the entry in the library is updated, not doubled.
  await page.getByLabel('Phone').first().fill('+90 555');
  await button(page, 'Save to library').click();
  await button(page, 'Update entry').click();
  await expect(page.getByRole('status')).toContainText('was saved to the library');

  await page.getByRole('link', { name: 'Quotes' }).click();
  await button(page, 'New quote').click();
  await button(page, 'Create quote').click();
  await button(page, 'Choose from library').click();
  await dialog(page).getByRole('searchbox').fill('MAVI');
  await dialog(page)
    .getByRole('button', { name: /Mavi Liman/ })
    .click();
  await expect(page.getByLabel('Company').first()).toHaveValue(compactQuote.client.company);
  await expect(page.getByLabel('Phone').first()).toHaveValue('+90 555');
  await expect(page.locator('section .doc-page').first()).toContainText('Mavi Liman');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Company').first()).toHaveValue('');

  // Deleting an entry can be undone and does not touch the quote it came from.
  await page.getByRole('link', { name: 'Library' }).click();
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('row', { name: /Mavi/ }).getByRole('link').click();
  await button(page, 'Edit client').click();
  await dialog(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No saved clients yet')).toBeVisible();
  await page.goto(`/#/quote/${compactQuote.id}`);
  await expect(page.getByLabel('Company').first()).toHaveValue(compactQuote.client.company);
  await page.getByRole('link', { name: 'Library' }).click();
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('row', { name: /Mavi/ })).toBeVisible();
});

test('catalog items are copied, without amounts in another currency', async ({ page }) => {
  await page.goto('/');
  await addCatalogItem(page, 'Audit', 'TRY', '700');
  await addCatalogItem(page, 'Workshop', 'EUR', '800');

  await page.getByRole('link', { name: 'Quotes' }).click();
  await button(page, 'New quote').click();
  await button(page, 'Create quote').click();
  await button(page, 'Add section').click();
  await button(page, 'Add from catalog').click();
  await expect(dialog(page).getByRole('heading', { level: 3 })).toHaveText([
    'In the currency of this quote (TRY)',
    'In another currency, added without a price',
  ]);
  await dialog(page).getByRole('button', { name: /Audit/ }).click();
  await expect(page.getByLabel('Line item', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Unit price (TRY)')).toHaveValue('1,200.00');
  await button(page, 'Details: Audit').click();
  await expect(page.getByLabel('Internal unit cost (TRY)')).toHaveValue('700.00');

  await button(page, 'Add from catalog').click();
  await dialog(page)
    .getByRole('button', { name: /Workshop/ })
    .click();
  await expect(page.getByRole('status')).toContainText('added without a price');
  await expect(page.getByLabel('Unit price (TRY)').nth(1)).toHaveValue('0.00');
  await button(page, 'Add cost: Workshop').click();
  await expect(page.getByLabel('Internal unit cost (TRY)').nth(1)).toBeFocused();
  await expect(page.getByLabel('Internal unit cost (TRY)').nth(1)).toHaveValue('');

  // Later changes in the catalog do not reach the quote.
  const quoteUrl = page.url();
  await page.goto('/#/library/catalog');
  await button(page, 'Audit').click();
  await dialog(page).getByLabel('Unit price (TRY)').fill('9999');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row', { name: /Audit/ })).toContainText('9,999.00');
  await page.goto(quoteUrl);
  await expect(page.getByLabel('Unit price (TRY)').first()).toHaveValue('1,200.00');
});

test('hiding the margin covers the catalog, and hidden costs are not lost', async ({ page }) => {
  await page.goto('/');
  await addCatalogItem(page, 'Audit', 'TRY', '777.31');
  await expect(page.locator('main')).toContainText(SECRET_PATTERN);
  await button(page, 'Hide costs').click();
  const expectNoTrace = async () => {
    const text = (await page.locator('body').innerText()).replaceAll('Show all fields', '');
    expect(text).not.toMatch(/margin|cost|profit|777[.,]31/i);
    await expect(page.getByLabel(/cost/i)).toHaveCount(0);
  };
  await expectNoTrace();

  await button(page, 'Audit').click();
  await expectNoTrace();
  await dialog(page).getByLabel('Line item').fill('Site audit');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(button(page, 'Site audit')).toBeVisible();

  await page.getByRole('link', { name: 'Quotes' }).click();
  await expectNoTrace();
  await button(page, 'New quote').click();
  await button(page, 'Create quote').click();
  await button(page, 'Add section').click();
  await button(page, 'Add from catalog').click();
  await expectNoTrace();
  await dialog(page)
    .getByRole('button', { name: /Site audit/ })
    .click();
  await expectNoTrace();
  await openLines(page);
  await expectNoTrace();
  await button(page, 'Save to catalog: Site audit').click();
  await expect(page.getByRole('status')).toContainText('already in the library');
  await expectNoTrace();

  await button(page, 'Show all fields').click();
  await expect(page.getByLabel('Internal unit cost (TRY)')).toHaveValue('777.31');
});

test('clients and lines can be saved from a quote that is locked', async ({ page }) => {
  await importQuote(page, { ...shortQuote, client: compactQuote.client });
  await page.goto(`/#/quote/${shortQuote.id}`);
  const edit = button(page, 'Edit');
  if (await edit.isVisible()) await edit.click();
  await expect(page.getByLabel('Quote title')).toBeDisabled();
  await expect(button(page, 'Choose from library')).toHaveCount(0);
  await button(page, 'Save to library').click();
  await expect(page.getByRole('status')).toContainText('was saved');
  await openLines(page);
  await button(page, 'Save to catalog: Workshop').click();
  await expect(page.getByRole('status')).toContainText('“Workshop” was saved');
  await page.goto('/#/library/catalog');
  await expect(page.getByRole('row', { name: /Workshop/ })).toContainText('€100.00');
});

test('the library is part of the backup, even without any quote', async ({ page, browser }) => {
  await page.goto('/');
  await button(page, 'Backups').click();
  await expect(button(page, 'Back up')).toBeDisabled();
  await page.keyboard.press('Escape');
  await addCatalogItem(page, 'Audit', 'TRY', '700');
  const file = await download(page, async () => {
    await button(page, 'Back up').click();
    await button(page, 'Download file').click();
  });
  const buffer = await readFile(await file.path());

  const elsewhere = await (await browser.newContext({ locale: 'en-US' })).newPage();
  await elsewhere.goto(new URL('/', page.url()).href);
  const restore = async () => {
    await chooseBackup(elsewhere, 'Import');
    await elsewhere
      .locator('input[type=file]')
      .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
  };
  await restore();
  await expect(dialog(elsewhere)).toContainText('Library and templates: 1 new, 0 different.');
  await dialog(elsewhere).getByRole('button', { name: 'Import' }).click();
  await expect(elsewhere.getByRole('status')).toContainText('Library entries. New: 1');

  // Changed on this device: the local entry wins unless told otherwise.
  await elsewhere.goto(new URL('/#/library/catalog', page.url()).href);
  await button(elsewhere, 'Audit').click();
  await dialog(elsewhere).getByLabel('Unit price (TRY)').fill('5');
  await dialog(elsewhere).getByRole('button', { name: 'Save' }).click();
  await expect(elsewhere.getByRole('row', { name: /Audit/ })).toContainText('5.00');
  await restore();
  await dialog(elsewhere).getByLabel('Replace the different ones').check();
  await dialog(elsewhere).getByRole('button', { name: 'Import' }).click();
  await expect(elsewhere.getByRole('row', { name: /Audit/ })).toContainText('1,200.00');
  await elsewhere.context().close();
});
