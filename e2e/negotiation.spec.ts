import { expect, type Page } from '@playwright/test';
import type { Quote } from '../src/domain/quote';
import { buildItem, buildSection } from '../src/domain/testing/builders';
import { importWorkspace } from './actions';
import { compactQuote } from './fixtures';
import { test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const desk = (page: Page) => page.getByRole('dialog');
const result = (page: Page) => page.getByRole('region', { name: 'Result' });

const item = { taxRateBps: 2_000 };
/** Sells for 1,000.00 and costs 600.00; with tax, the client pays 1,200.00. */
const quote: Quote = {
  ...compactQuote,
  id: 'deal',
  number: 'TKL-2026-201',
  revision: 1,
  title: 'Portal',
  currency: 'GBP',
  discount: null,
  withholding: { enabled: false, rateBps: 2_000 },
  sections: [
    buildSection([
      buildItem({ ...item, id: 'a', title: 'Design', unitPrice: 700_00, unitCost: 450_00 }),
      buildItem({ ...item, id: 'b', title: 'Training', unitPrice: 200_00, unitCost: 100_00 }),
      buildItem({ ...item, id: 'c', title: 'Report', unitPrice: 100_00, unitCost: 50_00 }),
    ]),
  ],
};
const sent: Quote = {
  ...quote,
  ...{ id: 'sent', number: 'TKL-2026-202', status: 'sent', sentAt: '2026-01-06T09:00:00.000Z' },
};
const unknown: Quote = {
  ...quote,
  ...{ id: 'unknown', number: 'TKL-2026-203' },
  sections: [
    buildSection([
      buildItem({ ...item, title: 'Design', unitPrice: 700_00, unitCost: 450_00 }),
      buildItem({ ...item, title: 'Hosting', unitPrice: 300_00, unitCost: null }),
    ]),
  ],
};

test.beforeEach(async ({ page }) => {
  await importWorkspace(page, [quote, sent, unknown]);
});

async function openDraftDesk(page: Page, id = quote.id) {
  await page.goto(`/#/quote/${id}`);
  await button(page, 'Summary & Margin').click();
  await button(page, 'Negotiation desk').click();
}

test('a discount shows its effect at once and is applied as one step', async ({ page }) => {
  await openDraftDesk(page);
  const apply = button(page, 'Apply discount');
  await expect(apply).toBeDisabled();
  await expect(desk(page)).toContainText('Break-even discount40% (£400.00)');
  await expect(desk(page)).toContainText('Discount up to the red line25% (£250.00)');

  await desk(page).getByLabel('Discount (%)').fill('25');
  await expect(result(page)).toContainText('£900.00');
  await expect(result(page)).toContainText('Net profit£150.00now £400.00');
  await expect(result(page)).toContainText('Margin20%now 40%');
  await expect(result(page).getByRole('status')).toHaveText('Above the red line');
  const slider = page.getByRole('slider', { name: 'Discount' });
  await expect(slider).toHaveValue('2500');
  await slider.press('ArrowRight');
  await expect(desk(page).getByLabel('Discount (%)')).toHaveValue('25.5');
  await expect(result(page).getByRole('status')).toHaveText('Below the red line');
  await desk(page).getByLabel('Discount (%)').fill('45');
  await expect(result(page).getByRole('status')).toHaveText('Loss');
  await expect(result(page)).toContainText('-£50.00');

  await desk(page).getByLabel('Discount (%)').fill('10');
  // Until then, the quote is as it was.
  await expect(page.locator('main aside').first()).toContainText('£1,200.00');
  await apply.click();
  await expect(desk(page)).toBeHidden();
  await expect(page.locator('main aside').first()).toContainText('£1,080.00');
  await expect(page.getByRole('status').filter({ hasText: 'now in the quote' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(page.locator('main aside').first()).toContainText('£1,200.00');
  await expect(button(page, 'Undo').first()).toBeDisabled();
});

test('a target amount is turned into a discount, with or without tax', async ({ page }) => {
  await openDraftDesk(page);
  await button(page, 'Target amount').click();
  const target = page.getByLabel('Amount the client wants (GBP)');
  await expect(target).toHaveValue('1,200.00');
  await target.fill('960');
  await expect(result(page)).toContainText('£200.00 (20%)');
  await target.fill('100.05');
  await expect(target).toHaveAccessibleDescription(/closest amount is £100\.0[46]/);
  await target.fill('1300');
  await expect(target).toHaveAccessibleDescription(/already lower/);
  await expect(button(page, 'Apply discount')).toBeDisabled();

  await page.getByLabel('This amount is').selectOption('Excluding VAT');
  await target.fill('900');
  await expect(result(page)).toContainText('£100.00 (10%)');
  await button(page, 'Apply discount').click();
  await expect(page.locator('main aside').first()).toContainText('£1,080.00');
});

test('lines become optional in a new revision of a sent quote', async ({ page }) => {
  await page.goto(`/#/quote/${sent.id}`);
  await button(page, 'Negotiation desk').click();
  await expect(desk(page)).toContainText('Enter a discount or a target amount');
  await button(page, 'Target amount').click();
  await page.getByLabel('Amount the client wants (GBP)').fill('960');
  const first = desk(page).getByRole('listitem').first();
  // Leaving out a line keeps more of the profit than a discount of the same size.
  await expect(first).toContainText('Training');
  await expect(first).toContainText('Payable: £960.00');
  await expect(first).toContainText('Profit £300.00, margin 37.5%');
  await expect(result(page)).toContainText('Net profit£200.00');
  await button(page, 'Make optional: Training').click();

  await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText('TKL-2026-202-R2');
  await button(page, 'Summary & Margin').click();
  await expect(page.locator('main aside').first()).toContainText('£960.00');
  await page.goto('/#/quote/sent');
  await expect(page.getByText('£1.200,00').first()).toBeAttached();
  // An older revision is history, and not up for negotiation.
  await expect(button(page, 'Negotiation desk')).toHaveCount(0);
});

test('with costs missing, nothing is presented as certain', async ({ page }) => {
  await openDraftDesk(page, unknown.id);
  await expect(desk(page)).toContainText('Lines without a cost: 1.');
  await expect(desk(page)).toContainText('Break-even discountat most 55% (£550.00)');
  await expect(result(page)).toContainText('Net profitat most £550.00');
  await expect(result(page).getByRole('status')).toHaveText('Not certain, costs are missing');
  await desk(page).getByLabel('Discount (%)').fill('60');
  await expect(result(page).getByRole('status')).toHaveText('Loss');
});

test('the red line is remembered in this browser, outside the quotes', async ({ page }) => {
  await openDraftDesk(page);
  await page.getByLabel('Red line: lowest margin (%)').fill('35');
  await desk(page).getByLabel('Discount (%)').fill('10');
  await expect(result(page).getByRole('status')).toHaveText('Below the red line');
  await page.keyboard.press('Escape');
  await page.reload();
  await openDraftDesk(page);
  await expect(page.getByLabel('Red line: lowest margin (%)')).toHaveValue('35');
  await expect(desk(page).getByLabel('Discount (%)')).toHaveValue('0');
});

test('while costs are hidden there is no trace of the desk', async ({ page }) => {
  await page.goto(`/#/quote/${sent.id}`);
  await expect(button(page, 'Negotiation desk')).toBeVisible();
  await button(page, 'Hide costs').click();
  for (const id of [sent.id, quote.id]) {
    await page.goto(`/#/quote/${id}`);
    await page.reload();
    await button(page, 'Summary').click();
    await expect(page.locator('main aside').first()).toContainText('£1,200.00');
    // Titles and other attributes count as well, but not the margins of the style sheets.
    const html = await page.evaluate(() => {
      const body = document.body.cloneNode(true) as HTMLElement;
      for (const element of body.querySelectorAll('style, script')) element.remove();
      for (const element of body.querySelectorAll('[style]')) element.removeAttribute('style');
      return body.innerHTML;
    });
    expect(html).not.toMatch(/negotiat|red line|profit|margin|cost/i);
  }
});
