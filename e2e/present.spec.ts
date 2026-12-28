import { expect, type Page } from '@playwright/test';
import type { Quote } from '../src/domain/quote';
import { buildItem, buildSection } from '../src/domain/testing/builders';
import { importWorkspace, openOutput } from './actions';
import { compactQuote } from './fixtures';
import { test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const show = (page: Page) => page.getByRole('dialog', { name: 'Portal' });
const total = (page: Page) => show(page).getByRole('status');
const summary = (page: Page) => page.locator('main aside').first();

const item = { taxRateBps: 2_000 };
/** £1,200.00 with tax; the options add £240.00 and £120.00. */
const quote: Quote = {
  ...compactQuote,
  id: 'draft',
  number: 'TKL-2026-301',
  revision: 1,
  title: 'Portal',
  language: 'en',
  currency: 'GBP',
  discount: null,
  withholding: { enabled: false, rateBps: 2_000 },
  sections: [
    buildSection([
      buildItem({ ...item, id: 'a', title: 'Design', unitPrice: 1_000_00, unitCost: 437_19 }),
      buildItem({
        ...{ ...item, id: 'b', title: 'Training', inclusion: 'optional' },
        ...{ unitPrice: 200_00, unitCost: 83_47 },
      }),
      buildItem({
        ...{ ...item, id: 'c', title: 'Report', inclusion: 'optional' },
        ...{ unitPrice: 100_00, unitCost: 41_53 },
      }),
    ]),
  ],
};
const sentAt = '2026-01-06T09:00:00.000Z';
const sent: Quote = { ...quote, id: 'sent', number: 'TKL-2026-302', status: 'sent', sentAt };

test.beforeEach(async ({ page }) => {
  await importWorkspace(page, [quote, sent]);
});

async function present(page: Page, id: string) {
  await page.goto(`/#/quote/${id}`);
  await openOutput(page);
  await button(page, 'Presentation').click();
  await expect(show(page)).toBeVisible();
}

const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null);

test('options change the total live and are applied as one step', async ({ page }) => {
  await present(page, quote.id);
  await expect.poll(() => isFullscreen(page)).toBe(true);
  await expect(total(page)).toContainText('£1,200.00');
  await expect(button(page, 'Apply choice')).toHaveCount(0);

  await show(page)
    .getByRole('checkbox', { name: /Training/ })
    .check();
  await expect(total(page)).toContainText('£1,440.00');
  await show(page)
    .getByRole('checkbox', { name: /Report/ })
    .check();
  await expect(total(page)).toContainText('£1,560.00');
  await button(page, 'Reset choice').click();
  await expect(total(page)).toContainText('£1,200.00');
  await expect(show(page).getByRole('checkbox', { checked: true })).toHaveCount(0);

  await show(page)
    .getByRole('checkbox', { name: /Training/ })
    .check();
  await show(page)
    .getByRole('checkbox', { name: /Report/ })
    .check();
  await button(page, 'Apply choice').click();
  await expect(show(page)).toBeHidden();
  await expect.poll(() => isFullscreen(page)).toBe(false);
  await button(page, 'Summary').click();
  await expect(summary(page)).toContainText('£1,560.00');
  await button(page, 'Undo').first().click();
  await expect(summary(page)).toContainText('£1,200.00');
  await expect(button(page, 'Undo').first()).toBeDisabled();
});

test('a choice is not lost or saved without asking', async ({ page }) => {
  await present(page, quote.id);
  await button(page, 'Close presentation').click();
  await expect(show(page)).toBeHidden();

  await present(page, quote.id);
  await show(page)
    .getByRole('checkbox', { name: /Training/ })
    .check();
  await button(page, 'Close presentation').click();
  const question = page.getByRole('dialog', { name: 'The choice was not applied' });
  await question.getByRole('button', { name: 'Back to presentation' }).click();
  await expect(total(page)).toContainText('£1,440.00');
  await button(page, 'Close presentation').click();
  await question.getByRole('button', { name: 'Close without applying' }).click();
  await expect(show(page)).toBeHidden();
  await button(page, 'Summary').click();
  await expect(summary(page)).toContainText('£1,200.00');
  await expect(button(page, 'Undo').first()).toBeDisabled();
});

test('a sent quote stays as it is and the choice opens a new revision', async ({ page }) => {
  await present(page, sent.id);
  await show(page)
    .getByRole('checkbox', { name: /Training/ })
    .check();
  await button(page, 'New revision with this choice').click();
  await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText('TKL-2026-302-R2');
  await button(page, 'Summary').click();
  await expect(summary(page)).toContainText('£1,440.00');

  // The first revision is history by now: it can be shown, but not changed or revised again.
  await present(page, sent.id);
  await expect(total(page)).toContainText('£1,200.00');
  await show(page)
    .getByRole('checkbox', { name: /Report/ })
    .check();
  await expect(button(page, 'New revision with this choice')).toHaveCount(0);
  await button(page, 'Close presentation').click();
  await expect(page.getByText('This is an older revision')).toBeVisible();
});

test('nothing on the page tells of costs, also after closing', async ({ page }) => {
  await present(page, quote.id);
  const expectNoCosts = async () => {
    const html = await page.evaluate(() => {
      const body = document.body.cloneNode(true) as HTMLElement;
      for (const element of body.querySelectorAll('style, script')) element.remove();
      for (const element of body.querySelectorAll('[style]')) element.removeAttribute('style');
      const values = [...document.querySelectorAll('input')].map(({ value }) => value);
      return body.innerHTML + values.join(' ');
    });
    expect(html).not.toMatch(/437[.,]19|83[.,]47|41[.,]53|negotiat|profit|margin/i);
  };
  await expectNoCosts();
  await button(page, 'Close presentation').click();
  await expect(show(page)).toBeHidden();
  await button(page, 'Open all').click();
  await expectNoCosts();
  await expect(button(page, 'Show all fields')).toBeVisible();
});
