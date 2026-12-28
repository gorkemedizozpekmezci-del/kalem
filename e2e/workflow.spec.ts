import { expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { chooseBackup, download, importQuote, openLines } from './actions';
import { longQuote } from './fixtures';
import { test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Presses Tab until the element has the focus, like someone without a mouse would. */
async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  for (let presses = 0; presses < 150; presses++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`${target.toString()} cannot be reached with ${key}`);
}

test('from template to approval and revision, with the keyboard only', async ({ page }) => {
  const { keyboard } = page;
  await page.goto('/');
  await expect(button(page, 'New quote')).toBeVisible();

  await tabTo(page, button(page, 'New quote'));
  await keyboard.press('Enter');
  await tabTo(page, page.getByRole('radio', { name: 'Blank quote' }));
  await keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Web development' })).toBeChecked();
  await tabTo(page, page.getByLabel('Document language'));
  await keyboard.press('T');
  await expect(page.getByLabel('Document language')).toHaveValue('tr');
  await tabTo(page, button(page, 'Create quote'));
  await keyboard.press('Enter');

  // The focus starts at the heading of the new page.
  await expect(page.getByRole('heading', { level: 1, name: /^TKL-/ })).toBeFocused();
  await expect(page.locator('.doc-page .doc-title').first()).toHaveText('Web sitesi geliştirme');

  await tabTo(page, page.getByLabel('Company').first());
  await keyboard.type('Mavi Liman');
  const price = page.getByLabel('Unit price (TRY)').first();
  await tabTo(page, price);
  await keyboard.type('1500,50');
  await tabTo(page, button(page, 'Move down: Keşif çalıştayı'));
  await expect(price).toHaveValue(/1[.,]500[.,]50/);

  await keyboard.press('Enter');
  await expect(page.getByLabel('Line item', { exact: true }).nth(1)).toHaveValue('Keşif çalıştayı');
  await keyboard.press('Control+z');
  await expect(page.getByLabel('Line item', { exact: true }).first()).toHaveValue(
    'Keşif çalıştayı',
  );

  await tabTo(page, button(page, 'Mark as sent'), 'Shift+Tab');
  await keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Lines with a unit price of 0: Arayüz tasarımı');
  await expect(dialog).not.toContainText('There is no client name');
  await tabTo(page, dialog.getByRole('button', { name: 'Mark as sent' }));
  await keyboard.press('Enter');

  await expect(page.getByText(/^Sent quotes are locked/)).toBeVisible();
  await tabTo(page, button(page, 'Mark as approved'));
  await keyboard.press('Enter');
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  await tabTo(page, button(page, 'Create a new revision to edit'));
  await keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: /-R2$/ })).toBeFocused();
  await expect(page.getByLabel('Company').first()).toHaveValue('Mavi Liman');
});

test('Escape closes a dialog and returns to the button that opened it', async ({ page }) => {
  await page.goto('/');
  await button(page, 'New quote').press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(button(page, 'New quote')).toBeFocused();
});

test('edits survive a reload right after typing', async ({ page }) => {
  await page.goto('/');
  await button(page, 'New quote').click();
  await button(page, 'Create quote').click();
  await page.getByLabel('Quote title').fill('Saved in time');
  await page.reload();
  await expect(page.getByLabel('Quote title')).toHaveValue('Saved in time');
});

test('edits of a long quote survive a reload right after typing, every time', async ({ page }) => {
  await importQuote(page, longQuote);
  await page.goto(`/#/quote/${longQuote.id}`);
  for (let i = 1; i <= 8; i++) {
    await page.getByLabel('Quote title').fill(`Edit ${i}`);
    await page.reload();
    await expect(page.getByLabel('Quote title')).toHaveValue(`Edit ${i}`);
  }
});

test('a backup brings back a deleted quote with its costs', async ({ page }) => {
  await importQuote(page, longQuote);
  const row = page.getByRole('row', { name: new RegExp(longQuote.title) });
  const backUp = page.getByRole('contentinfo').getByRole('button', { name: 'Back up' });

  await backUp.click();
  await expect(page.getByRole('dialog')).toContainText('do not send');
  await page.keyboard.press('Escape');
  const file = await download(page, async () => {
    await backUp.click();
    await button(page, 'Download file').click();
  });
  const backup = await readFile(await file.path());

  await row.getByRole('button').click();
  await button(page, 'Delete quote').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete quote' }).click();
  await expect(row).toBeHidden();

  await chooseBackup(page, 'Import');
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(row).toBeVisible();
  await page.goto(`/#/quote/${longQuote.id}`);
  await openLines(page);
  await expect(page.getByLabel('Internal unit cost (TRY)').first()).toHaveValue(/777[.,]31/);
});

test('hiding the margin removes every trace of it and survives a reload', async ({ page }) => {
  await importQuote(page, longQuote);
  await page.goto(`/#/quote/${longQuote.id}`);
  await openLines(page);
  await button(page, 'Hide costs').click();
  expect(await page.locator('body').innerText()).not.toMatch(/margin|cost|profit|777[.,]31/i);
  await page.reload();
  await expect(button(page, 'Show all fields')).toBeVisible();
  for (const view of ['Edit', 'Preview', 'Summary']) {
    const tab = button(page, view);
    if (await tab.isVisible()) await tab.click();
    expect(await page.locator('body').innerText()).not.toMatch(/margin|cost|profit|777[.,]31/i);
  }
});
