import { expect, type Page } from '@playwright/test';
import { chooseOutput, importQuote, openLines } from './actions';
import { compactQuote, SECRET_PATTERN } from './fixtures';
import { test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const save = (page: Page) => dialog(page).getByRole('button', { name: 'Save', exact: true });
const notice = (page: Page) => page.getByRole('status').last();
const firstPrice = (page: Page) => page.getByLabel('Unit price (TRY)').first();
const firstCost = (page: Page) => page.getByLabel('Internal unit cost (TRY)').first();

async function saveAs(page: Page, name: string, prices: 'Keep prices' | 'Reset prices') {
  await chooseOutput(page, 'Save as template');
  await dialog(page).getByLabel('Template name').fill(name);
  await dialog(page).getByRole('radio', { name: prices }).check();
  await save(page).click();
  await expect(notice(page)).toContainText(`“${name}” was saved`);
}

async function startFrom(page: Page, name: string) {
  await page.goto('/#/');
  await button(page, 'New quote').click();
  await dialog(page)
    .getByRole('group', { name: 'My templates' })
    .getByRole('radio', { name })
    .check();
}

test('a quote becomes a template and starts new quotes, with or without prices', async ({
  page,
}) => {
  await importQuote(page, {
    ...compactQuote,
    brand: { ...compactQuote.brand, design: 'corporate' },
    discount: { kind: 'amount', amount: 50_00 },
  });
  await page.goto(`/#/quote/${compactQuote.id}`);
  await saveAs(page, 'Priced', 'Keep prices');
  await saveAs(page, 'Bare', 'Reset prices');

  await startFrom(page, 'Priced');
  // The quote is Turkish while the app is in English; the template decides.
  const language = dialog(page).getByLabel('Document language');
  await expect(language).toBeDisabled();
  await expect(language).toHaveValue('tr');
  await expect(dialog(page)).toContainText('Fixed here, because the language is saved');
  await dialog(page).getByRole('radio', { name: 'Blank quote' }).check();
  await expect(language).toBeEnabled();
  await expect(language).toHaveValue('en');
  await dialog(page).getByRole('radio', { name: 'Priced' }).check();
  await button(page, 'Create quote').click();

  await expect(page.getByLabel('Quote title')).toHaveValue(compactQuote.title);
  await expect(page.getByLabel('Company').first()).toHaveValue('');
  await expect(firstPrice(page)).toHaveValue('1,250.75');
  await openLines(page);
  await expect(firstCost(page)).toHaveValue('777.31');
  const sheet = page.locator('section .doc-page').first();
  await expect(sheet).toHaveAttribute('data-design', 'corporate');
  await expect(sheet).toContainText('Kapsam ve fiyatlar');
  await expect(sheet).not.toContainText('Mavi Liman');

  await startFrom(page, 'Bare');
  await button(page, 'Create quote').click();
  await expect(page.getByLabel('Quote title')).toHaveValue(compactQuote.title);
  await expect(firstPrice(page)).toHaveValue('0.00');
  await openLines(page);
  await expect(firstCost(page)).toHaveValue('');
  await expect(page.locator('section .doc-page').first()).not.toContainText('₺50,00');
});

test('templates are renamed, overwritten by name, deleted and brought back', async ({ page }) => {
  await importQuote(page, compactQuote);
  await page.goto(`/#/quote/${compactQuote.id}`);
  await saveAs(page, 'Portal', 'Keep prices');

  await page.goto('/#/library/templates');
  await button(page, 'Portal').click();
  await dialog(page).getByLabel('Template name').fill('Customer portal');
  await save(page).click();
  await expect(button(page, 'Customer portal')).toBeVisible();

  await page.goto(`/#/quote/${compactQuote.id}`);
  await chooseOutput(page, 'Save as template');
  await dialog(page).getByLabel('Template name').fill('customer PORTAL');
  await dialog(page).getByRole('radio', { name: 'Reset prices' }).check();
  await dialog(page).getByRole('button', { name: 'Overwrite' }).click();
  await expect(notice(page)).toContainText('was saved');
  await page.goto('/#/library/templates');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('row').last()).toContainText('TRY, no prices');

  await button(page, 'customer PORTAL').click();
  await dialog(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('You have no templates of your own yet')).toBeVisible();
  await notice(page).getByRole('button', { name: 'Undo' }).click();
  await expect(button(page, 'customer PORTAL')).toBeVisible();
});

test('with the margin hidden, saving a template says nothing about costs', async ({ page }) => {
  await importQuote(page, compactQuote);
  await page.goto(`/#/quote/${compactQuote.id}`);
  await chooseOutput(page, 'Save as template');
  await expect(dialog(page)).toContainText('internal costs');
  await page.keyboard.press('Escape');

  await button(page, 'Hide costs').click();
  await chooseOutput(page, 'Save as template');
  await expect(dialog(page)).toContainText('Unit prices and discounts are saved as they are.');
  const expectNoTrace = async () => {
    const text = (await page.locator('body').innerText()).replaceAll('Show all fields', '');
    expect(text).not.toMatch(/margin|cost|profit/i);
    expect(text).not.toMatch(SECRET_PATTERN);
  };
  await expectNoTrace();
  await dialog(page).getByLabel('Template name').fill('Quiet');
  await save(page).click();
  await page.goto('/#/library/templates');
  await button(page, 'Quiet').click();
  await expectNoTrace();
  await page.keyboard.press('Escape');

  // Hidden is not lost: the costs are there again once they may be seen.
  await startFrom(page, 'Quiet');
  await expectNoTrace();
  await button(page, 'Create quote').click();
  await button(page, 'Show all fields').click();
  await openLines(page);
  await expect(firstCost(page)).toHaveValue('777.31');
});

test('a dialog that could not be saved stays open with everything typed', async ({ page }) => {
  await page.goto('/#/library/clients');
  await button(page, 'New client').click();
  await dialog(page).getByLabel('Company').fill('Typed with care');
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put') ?? {};
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    };
    Object.assign(window, {
      repairStorage: () => {
        Object.defineProperty(IDBObjectStore.prototype, 'put', original);
      },
    });
  });
  await save(page).click();
  await expect(dialog(page).getByRole('alert')).toContainText('Storage is full');
  await expect(dialog(page).getByLabel('Company')).toHaveValue('Typed with care');

  await page.evaluate(() => {
    (window as unknown as { repairStorage: () => void }).repairStorage();
  });
  await save(page).dblclick();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByText('Storage is full')).toHaveCount(0);
});
