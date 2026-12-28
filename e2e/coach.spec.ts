import { expect, type Page } from '@playwright/test';
import { createWorkspaceBackup } from '../src/domain/backup';
import { defaultRateInputs } from '../src/domain/hourly-rate';
import type { Quote } from '../src/domain/quote';
import { buildItem, buildQuote, buildSection } from '../src/domain/testing/builders';
import { DEFAULT_SETTINGS, EMPTY_WORKSPACE } from '../src/domain/workspace';
import { chooseOutput, importFile } from './actions';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

test.use({ viewport: { width: 1440, height: 900 } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const hourlyRate = {
  ...defaultRateInputs({ currency: 'TRY' }),
  ...{ monthlyNet: 60_000_00, monthlyCosts: 15_000_00 },
};
/** Without a payment plan, a schedule and a word about revisions, and priced too low. */
const quote = buildQuote({
  ...{ id: 'q', title: 'Web', validUntil: '2099-01-01', terms: 'Net 30' },
  client: { ...buildQuote().client, name: 'Deniz' },
  sections: [
    buildSection([
      buildItem({ title: 'Tasarım', description: 'Üç sayfa', unitPrice: 900_00, unitCost: 800_00 }),
    ]),
  ],
});
const setUp = (page: Page, quotes: Quote[], settings = DEFAULT_SETTINGS) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup({ ...EMPTY_WORKSPACE, quotes, settings }, '2026-01-05T09:00:00.000Z'),
    ),
  );

test('the hourly rate is calculated, kept and used in the catalog', async ({ page }) => {
  await page.goto('/#/library/catalog');
  await page.getByRole('link', { name: 'Hourly rate' }).click();
  const result = page.getByRole('status').first();
  await expect(result).toContainText('Enter your net income target');
  await page.getByLabel('Monthly net income target (TRY)').fill('60000');
  await page.getByLabel('Monthly fixed costs (TRY)').fill('15000');
  await expect(result).toContainText(/978\.26.*1,222\.83/s);
  await expect(result).toContainText('230 working days a year, with 1,104 hours billable.');

  await button(page, 'New catalog item').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Unit price (TRY)')).toHaveValue('1,222.83');
  await expect(dialog.getByLabel('Internal unit cost (TRY)')).toHaveValue('978.26');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(result).toContainText('1,222.83');
  await page.getByLabel('Target margin (%)').fill('0');
  await button(page, 'Update this item').click();
  await expect(page.getByText('Hourly work updated.')).toBeVisible();
  await page.getByRole('link', { name: 'Catalog', exact: true }).click();
  const row = page.getByRole('row', { name: /Hourly work/ });
  await expect(row).toContainText(/978\.26.*978\.26/s);
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(row).toContainText('1,222.83');
});

test('what cannot be calculated is explained, and is not kept', async ({ page }) => {
  await setUp(page, [], { ...DEFAULT_SETTINGS, hourlyRate });
  await page.goto('/#/library/rate');
  const result = page.getByRole('status').first();
  await page.getByLabel('Average tax rate (%)').fill('100');
  await expect(result).toContainText('at 100% nothing is left for you');
  await page.getByLabel('Target margin (%)').fill('100');
  await expect(result).toContainText('the price would be infinite');
  await page.getByLabel('Billable time (%)').fill('0');
  await expect(result).toContainText('Billable time has to be at least 1%');
  await page.getByLabel('Days off a year').fill('365');
  await expect(result).toContainText('no working day is left');
  await expect(page.locator('main')).not.toContainText(/NaN|∞|Infinity/);
  await expect(button(page, 'New catalog item')).toHaveCount(0);
  await expectAccessible(page, 'rate with issues');
  await page.reload();
  await expect(result).toContainText('1,222.83');
});

test('the working day follows the settings while the calculator is open', async ({ page }) => {
  await setUp(page, [], { ...DEFAULT_SETTINGS, hourlyRate });
  await page.goto('/#/library/rate');
  const result = page.getByRole('status').first();
  await expect(result).toContainText('978.26');
  await button(page, 'Settings').click();
  const settings = page.getByRole('dialog');
  await settings.getByLabel('Hours in a working day').fill('4');
  await settings.getByRole('button', { name: 'Save' }).click();
  await expect(settings).toHaveCount(0);
  await expect(page.getByLabel('Hours in a working day')).toHaveValue('4');
  await expect(result).toContainText('1,956.52');
  // The other way round, and from another tab.
  const other = await page.context().newPage();
  await other.goto('/#/library/rate');
  await other.getByLabel('Hours in a working day').fill('8');
  await other.getByLabel('Target margin (%)').fill('0');
  await expect(page.getByLabel('Hours in a working day')).toHaveValue('8');
  await expect(page.getByLabel('Target margin (%)')).toHaveValue('0');
  await expect(result).not.toContainText('1,222.83');
});

test('while costs are hidden, there is no hourly rate', async ({ page }) => {
  await setUp(page, [quote], { ...DEFAULT_SETTINGS, hourlyRate });
  await page.goto('/#/library/rate');
  await expect(page.getByRole('status').first()).toContainText('978.26');
  await button(page, 'Hide costs').click();
  await expect(page.getByText('closed while costs are hidden')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Hourly rate' })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/978|1,222|60,000/);
  await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
  await page.goto('/#/library/catalog');
  await expect(page.getByRole('link', { name: 'Hourly rate' })).toHaveCount(0);
});

test('tips lead to their part, are turned off one by one or all at once', async ({ page }) => {
  // The button of the tips moves along while the page scrolls to a part, and a click would miss it.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setUp(page, [quote], { ...DEFAULT_SETTINGS, hourlyRate });
  await page.goto('/#/quote/q');
  const tips = page.getByRole('button', { name: /^\d tips?$/ });
  await expect(tips).toHaveText(/6 tips/);
  await tips.click();
  for (const text of [
    'There is no payment plan',
    'does not mention revisions',
    'There is no schedule',
    'your prices may be outdated',
    'The margin is 11.11%, below your red line of 20%.',
    /base cost per hour \(TRY\s978\.26\): Tasarım/,
  ]) {
    await expect(page.getByRole('listitem').getByText(text)).toBeVisible();
  }
  await expectAccessible(page, 'tips');
  await page.getByRole('button', { name: /There is no schedule/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Schedule' })).toBeFocused();

  await tips.click();
  await button(page, 'Turn off this tip: No schedule').click();
  await expect(tips).toHaveText(/5 tips/);
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(tips).toHaveText(/6 tips/);

  // Rules about costs do not even have a name on the screen while those are hidden.
  await button(page, 'Hide costs').click();
  await expect(tips).toHaveText(/4 tips/);
  await tips.click();
  await expect(page.locator('main')).not.toContainText(/margin|red line|978/i);
  await page.keyboard.press('Escape');
  await page.goto('/#/');
  await button(page, 'Settings').click();
  const settings = page.getByRole('dialog');
  await expect(settings.getByLabel('No schedule')).toBeChecked();
  await expect(settings.getByLabel('Margin below your red line')).toHaveCount(0);
  await settings.getByLabel('No schedule').uncheck();
  await settings.getByRole('button', { name: 'Save' }).click();
  await page.goto('/#/quote/q');
  await expect(tips).toHaveText(/3 tips/);

  await page.goto('/#/');
  await button(page, 'Settings').click();
  await settings.getByLabel('Show tips').uncheck();
  await settings.getByRole('button', { name: 'Save' }).click();
  await page.goto('/#/quote/q');
  await expect(page.getByRole('heading', { level: 2, name: 'General' })).toBeVisible();
  await expect(tips).toHaveCount(0);
});

test('tips are shown before sending, but stop nobody', async ({ page }) => {
  await setUp(page, [quote], { ...DEFAULT_SETTINGS, hourlyRate });
  await page.goto('/#/quote/q');
  await button(page, 'Mark as sent').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('they do not stop you from sending');
  await expect(dialog).toContainText('There is no payment plan');
  await expect(dialog).toContainText('below your red line');
  await expectAccessible(page, 'sending with tips');
  await dialog.getByRole('button', { name: 'Mark as sent' }).click();
  await expect(page.getByText(/locked to keep the record/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^\d tips?$/ })).toHaveCount(0);
});

test('neither tips nor the rate reach the client', async ({ page }) => {
  await setUp(page, [quote], { ...DEFAULT_SETTINGS, hourlyRate });
  await page.goto('/#/quote/q');
  const SECRET = /978[.,]26|1[.,]222[.,]83|kırmızı|ipucu|red line/i;
  await expect(page.locator('section .doc-page')).toContainText('Tasarım');
  await expect(page.locator('section .doc-page')).not.toContainText(SECRET);
  await chooseOutput(page, 'Presentation');
  const presentation = page.getByRole('dialog', { name: 'Web' });
  await expect(presentation).toContainText('Tasarım');
  await expect(presentation).not.toContainText(SECRET);
});

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 320, height: 700 }],
] as const) {
  test(`the rate and the tips meet WCAG 2.2 AA without sideways scrolling: ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await setUp(page, [quote], { ...DEFAULT_SETTINGS, hourlyRate });
    await page.goto('/#/library/rate');
    await expect(page.getByRole('status').first()).toContainText('978.26');
    await expectAccessible(page, 'rate');
    await expectNoSidewaysScroll(page);
    await page.goto('/#/quote/q');
    await page.getByRole('button', { name: /^\d tips?$/ }).click();
    await expect(page.getByText('There is no payment plan')).toBeVisible();
    await expectAccessible(page, 'tips');
    // However many there are, the last one can be reached.
    const last = page.getByRole('button', { name: /^Turn off this tip/ }).last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    await expectNoSidewaysScroll(page);
    await page.goto('/#/');
    await button(page, 'Settings').click();
    await expectAccessible(page, 'settings with the coach');
  });
}
