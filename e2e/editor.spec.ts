import { expect, type Page } from '@playwright/test';
import { chooseOutput, importQuote, openLines, openOutput } from './actions';
import { compactQuote, shortQuote } from './fixtures';
import { test } from './test';

test.use({ viewport: { width: 1440, height: 900 } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const map = (page: Page) => page.getByRole('navigation', { name: 'Parts of the quote' });
const titles = (page: Page) => page.getByLabel('Line item', { exact: true });
const prices = (page: Page) => page.getByLabel('Unit price (TRY)');
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });

async function startBlankQuote(page: Page) {
  await page.goto('/');
  await button(page, 'New quote').click();
  await button(page, 'Create quote').click();
  await expect(page.getByLabel('Quote title')).toBeVisible();
}

test('lines are entered without leaving the keyboard', async ({ page }) => {
  const { keyboard } = page;
  await startBlankQuote(page);
  await button(page, 'Add section').click();
  await button(page, 'Add line').click();
  await expect(titles(page)).toBeFocused();

  for (const [title, quantity, price] of [
    ['Workshop', '2', '100'],
    ['Design', '3', '50,5'],
  ] as const) {
    await keyboard.type(title);
    await keyboard.press('Tab');
    await keyboard.type(quantity);
    await keyboard.press('Tab');
    await keyboard.type(price);
    await keyboard.press('Enter');
    await expect(titles(page).last()).toHaveValue('');
    await expect(titles(page).last()).toBeFocused();
  }
  await expect(titles(page)).toHaveCount(3);
  await expect(page.getByText(/^Section total/)).toContainText('351.50');

  // Only the last line goes on to a new one, and only with a price that makes sense.
  await prices(page).first().press('Enter');
  await prices(page).last().fill('12a');
  await prices(page).last().press('Enter');
  await expect(titles(page)).toHaveCount(3);
});

test('a closed line shows what is unusual about it, and where the cost is missing', async ({
  page,
}) => {
  await startBlankQuote(page);
  await button(page, 'Add section').click();
  await button(page, 'Add line').click();
  await titles(page).fill('Audit');
  await prices(page).fill('100');
  const line = page.getByRole('listitem').filter({ has: titles(page) });
  await expect(line).not.toContainText(/VAT|Optional|off/);

  await button(page, 'Details: Audit').click();
  await page.getByLabel('VAT (%)').fill('10');
  await page.getByLabel('Role in the quote').selectOption('Optional, selected');
  await line.getByLabel('Discount', { exact: true }).selectOption('Percent');
  await page.getByLabel('Discount (%)').fill('5');
  await button(page, 'Details: Audit').click();
  await expect(page.getByLabel('VAT (%)')).toHaveCount(0);
  for (const tag of ['VAT 10%', 'Optional, selected', '5% off']) {
    await expect(line.getByText(tag, { exact: true })).toBeVisible();
  }

  await button(page, 'Add cost: Audit').click();
  await expect(page.getByLabel('Internal unit cost (TRY)')).toBeFocused();
  await page.keyboard.type('19');
  await expect(line.getByText('Margin: 80%')).toBeVisible();
  await expect(button(page, 'Add cost: Audit')).toHaveCount(0);

  await page.getByLabel('Internal unit cost (TRY)').fill('');
  await button(page, 'Hide costs').click();
  await expect(line).not.toContainText(/cost|margin/i);
});

test('the map says what is missing, leads there and says when all is ready', async ({ page }) => {
  await startBlankQuote(page);
  await button(page, 'Missing: 1').click();
  await button(page, 'The quote has no title.').click();
  await expect(page.getByRole('heading', { name: 'General' })).toBeFocused();
  await page.getByLabel('Quote title').fill('Audit');
  await page.getByLabel('Company').first().fill('Mavi Liman');

  await map(page).getByRole('button', { name: 'Lines (0)' }).click();
  await expect(page.getByRole('heading', { name: 'Line items' })).toBeInViewport();
  await button(page, 'Add section').click();
  await button(page, 'Add line').click();
  await expect(button(page, 'To check: 1')).toBeVisible();
  await prices(page).fill('100');
  await expect(page.getByText('Ready to send')).toBeVisible();

  await map(page).getByRole('button', { name: 'Payment' }).click();
  await expect(page.getByLabel('Share (%)')).toHaveCount(0);
  await button(page, 'Add payment stage').click();
  await page.getByLabel('Share (%)').fill('40');
  await expect(map(page).getByRole('button', { name: 'Payment 40% (incomplete)' })).toHaveAttribute(
    'aria-current',
    'location',
  );
  await page.getByLabel('Share (%)').fill('100');
  await expect(map(page).getByRole('button', { name: 'Payment 100%', exact: true })).toBeVisible();
  await expect(page.getByText('Ready to send')).toBeVisible();

  // Scrolling by hand moves the mark along.
  await page.mouse.move(300, 500);
  await page.mouse.wheel(0, -20_000);
  await expect(map(page).getByRole('button', { name: 'General' })).toHaveAttribute(
    'aria-current',
    'location',
  );
});

test('design and color are chosen above the pages, for this quote only', async ({ page }) => {
  await startBlankQuote(page);
  const sheet = page.locator('section .doc-page').first();
  const accent = () => sheet.evaluate((element) => element.outerHTML.includes('#a8481f'));
  await radio(page, 'Minimal').check();
  await expect(sheet).toHaveAttribute('data-design', 'minimal');
  await radio(page, 'Copper').check();
  await expect.poll(accent).toBe(true);
  await expect(page.getByText('1 page', { exact: true })).toBeVisible();
  await page.getByLabel('Custom color').fill('#123456');
  await expect(radio(page, 'Copper')).not.toBeChecked();

  await button(page, 'Undo').click();
  await expect(radio(page, 'Copper')).toBeChecked();
  await button(page, 'Undo').click();
  await expect(radio(page, 'Navy')).toBeChecked();
  await expect(radio(page, 'Minimal')).toBeChecked();

  // The profile is as it was.
  await startBlankQuote(page);
  await expect(radio(page, 'Classic')).toBeChecked();
});

test('a locked quote has a map and a page count, but no style to choose', async ({ page }) => {
  await importQuote(page, shortQuote);
  await page.goto(`/#/quote/${shortQuote.id}`);
  await expect(page.getByText(/^Sent quotes are locked/)).toBeVisible();
  await expect(page.getByText('1 page', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByText(/^(Ready to send|Missing|To check)/)).toHaveCount(0);
  await openLines(page);
  await expect(page.getByLabel('VAT (%)').first()).toBeDisabled();
  await expect(button(page, 'Add line')).toHaveCount(0);
  await map(page)
    .getByRole('button', { name: /^Terms/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Notes and terms' })).toBeInViewport();
});

test('everything that leaves a quote is in one panel, each with its purpose', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printed = 'yes';
    };
  });
  await importQuote(page, compactQuote);
  await page.goto(`/#/quote/${compactQuote.id}`);
  const opener = button(page, 'Export / Share');
  await opener.press('Enter');
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Files of a draft say “DRAFT”.')).toBeVisible();
  await expect(button(page, 'Save as PDF / Print')).toHaveAccessibleDescription(/client to sign/);
  await expect(button(page, 'Download interactive HTML')).toHaveAccessibleDescription(/options/);
  await expect(button(page, 'Save as template')).toHaveAccessibleDescription(/next quotes/);
  await page.keyboard.press('Escape');
  await expect(button(page, 'Save as template')).toHaveCount(0);
  await expect(opener).toBeFocused();

  await chooseOutput(page, 'Save as PDF / Print');
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');

  // A dialog returns to the button that led to it.
  await opener.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await button(page, 'Close presentation').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(opener).toBeFocused();

  await opener.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(button(page, 'Save as template')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(opener).toBeFocused();

  await opener.click();
  await page.mouse.click(5, 500);
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
});

test('marking as sent says that nothing is emailed, and what to do next', async ({ page }) => {
  await importQuote(page, compactQuote);
  await page.goto(`/#/quote/${compactQuote.id}`);
  await button(page, 'Mark as sent').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Kalem does not send email');
  await dialog.getByRole('button', { name: 'Mark as sent' }).click();
  await expect(page.getByRole('status')).toContainText('Now get the file from “Export / Share”');
  await expect(page.locator('.doc-draft')).toHaveCount(0);
  await openOutput(page);
  await expect(button(page, 'Save as PDF / Print')).toBeVisible();
  await expect(page.getByText('Files of a draft say')).toHaveCount(0);
});

test('from the list, marking as sent leads to the quote and its files', async ({ page }) => {
  await importQuote(page, compactQuote);
  await page.getByRole('row').last().getByRole('button').click();
  await button(page, 'Mark as sent').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as sent' }).click();
  await page.getByRole('status').getByRole('button', { name: 'View' }).click();
  await expect(button(page, 'Export / Share')).toBeVisible();
  await expect(page.getByText(/^Sent quotes are locked/)).toBeVisible();
});

test('optional parts are one line until they are needed', async ({ page }) => {
  await startBlankQuote(page);
  const share = page.getByLabel('Share (%)');
  const terms = page.getByLabel('Terms and conditions');
  await expect(page.getByText('Optional', { exact: true })).toHaveCount(4);
  await expect(share).toHaveCount(0);

  // Adding goes straight to the first field.
  await button(page, 'Add: Payment plan').click();
  await expect(page.getByLabel('Stage', { exact: true })).toBeFocused();
  await expect(share).toHaveValue('100');
  await button(page, 'Add: Delivery schedule').click();
  await expect(page.getByLabel('Milestone', { exact: true })).toBeFocused();
  await button(page, 'Add: Discount and withholding').click();
  await expect(page.getByLabel('Quote discount')).toBeFocused();
  await expect(page.getByLabel('Apply withholding tax')).toHaveAccessibleDescription(/net total/);

  // So does the map, to the heading.
  await expect(terms).toHaveCount(0);
  await map(page).getByRole('button', { name: 'Terms' }).click();
  await expect(page.getByRole('heading', { name: 'Notes and terms' })).toBeFocused();
  await terms.fill('Net 14');
  await terms.fill('');
  await expect(terms).toBeFocused();

  await page.reload();
  await expect(share).toHaveValue('100');
  await expect(page.getByLabel('Milestone', { exact: true })).toBeVisible();
  await expect(terms).toHaveCount(0);
});

test('the sender is asked for once and is one line from then on', async ({ page }) => {
  await startBlankQuote(page);
  await expect(page.getByLabel('Company')).toHaveCount(1);
  await button(page, 'Open settings').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Company').fill('Atölye Kuzey');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await button(page, 'Apply the current profile to this quote').click();
  const panel = page.locator('#part-sender');
  await expect(panel).toContainText('Atölye Kuzey');
  await expect(page.getByLabel('Company')).toHaveCount(1);

  await startBlankQuote(page);
  await expect(panel).toContainText('Atölye Kuzey');
  await button(page, 'Edit: Sender').click();
  await expect(panel.getByLabel('Company')).toHaveValue('Atölye Kuzey');
  await expect(panel.getByLabel('Company')).toBeFocused();
  await panel.getByLabel('Company').fill('');
  await expect(panel.getByLabel('Company')).toBeFocused();
});

test('short notes explain the terms, and those on costs go with the costs', async ({ page }) => {
  await startBlankQuote(page);
  await button(page, 'Add section').click();
  await button(page, 'Add line').click();
  await openLines(page);
  const role = page.getByLabel('Role in the quote');
  await expect(role).toHaveAccessibleDescription(/cannot remove/);
  await role.selectOption('Optional');
  await expect(role).toHaveAccessibleDescription(/can add it/);
  await role.selectOption('Optional, selected');
  await expect(role).toHaveAccessibleDescription(/can remove it/);
  await expect(page.getByLabel('Document language')).toHaveAccessibleDescription(/PDF and HTML/);
  await expect(button(page, 'TR Türkçe')).toHaveAccessibleDescription(/does not change/);

  const note = page.getByText(/^Internal costs and profit are visible only to you/);
  await expect(note).toBeVisible();
  await button(page, 'Hide costs').click();
  await expect(note).toHaveCount(0);
  await expect(page.locator('[title*="cost" i], [title*="profit" i]')).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(/margin|cost|profit/i);
});

test('the foot of every page says where the data is and offers a backup', async ({ page }) => {
  await page.goto('/');
  const foot = page.getByRole('contentinfo');
  await expect(foot).toContainText('All data stays in this browser');
  await expect(foot.getByRole('button')).toHaveCount(0);
  await importQuote(page, compactQuote);
  await foot.getByRole('button', { name: 'Back up' }).click();
  await expect(page.getByRole('dialog')).toContainText('do not send');
});

test('on a phone the map stays at hand, and so does a failure to save', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await importQuote(page, compactQuote);
  await page.goto(`/#/quote/${compactQuote.id}`);
  await map(page)
    .getByRole('button', { name: /^Terms/ })
    .click();
  await expect(page.getByLabel('Terms and conditions')).toBeInViewport();
  await expect(map(page)).toBeInViewport();
  await expect(button(page, 'Mark as sent')).not.toBeInViewport();

  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    };
  });
  await page.getByLabel('Terms and conditions').fill('Net 14');
  await expect(page.getByRole('alert')).toContainText('Storage is full');
  await expect(page.getByRole('alert')).toBeInViewport();
});
