import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { importQuote } from './actions';
import { compactQuote, longQuote, shortQuote } from './fixtures';

const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page, state: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_AA)
    // Faint by design. The status is also shown as text in the top bar.
    .exclude('.doc-draft')
    // Invisible copies of the preview, hidden from assistive technology.
    .exclude('.doc-measure')
    .exclude('.doc-print')
    .analyze();
  const found = violations.map(({ id, nodes }) => ({
    id,
    nodes: nodes.slice(0, 3).map(({ target, failureSummary }) => ({ target, failureSummary })),
  }));
  expect.soft(found, state).toEqual([]);
}

test('the scan does find faults', async ({ page }) => {
  await page.setContent('<main><h1>Page</h1><p style="color:#ccc">Faint</p><input /></main>');
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
  expect(violations.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['color-contrast', 'label']),
  );
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 375, height: 812 }],
] as const) {
  test.describe(device, () => {
    test.use({ viewport });

    test('list and dialogs meet WCAG 2.2 AA', async ({ page }) => {
      await page.goto('/');
      await expect(button(page, 'New quote')).toBeVisible();
      await expectAccessible(page, 'empty list');

      await importQuote(page, shortQuote);
      await expectAccessible(page, 'list');
      await page
        .getByRole('row', { name: /Consulting/ })
        .getByRole('button')
        .click();
      await expectAccessible(page, 'quote details');
      if (device === 'phone') await page.getByRole('button', { name: /Back to quotes/ }).click();

      for (const name of ['New quote', 'Import', 'Back up', 'Settings']) {
        await button(page, name).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expectAccessible(page, `dialog: ${name}`);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
      }
    });

    test('the form meets WCAG 2.2 AA', async ({ page }) => {
      await importQuote(page, compactQuote);
      await page.goto(`/#/quote/${compactQuote.id}`);
      await expect(page.getByLabel('Quote title')).toBeVisible();
      await expectAccessible(page, 'form');

      const price = page.getByLabel('Unit price (TRY)').first();
      await price.fill('12a');
      await expect(price).toHaveAttribute('aria-invalid', 'true');
      await expectAccessible(page, 'invalid number');
    });

    test('preview, summary and sending meet WCAG 2.2 AA', async ({ page }) => {
      await importQuote(page, compactQuote);
      await page.goto(`/#/quote/${compactQuote.id}`);
      await button(page, 'Preview').click();
      await expect(page.locator('section .doc-page').first()).toBeVisible();
      await expectAccessible(page, 'preview');
      await button(page, 'Summary & Margin').click();
      await expectAccessible(page, 'summary');

      await button(page, 'Mark as sent').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectAccessible(page, 'send dialog');
      await page.getByRole('dialog').getByRole('button', { name: 'Mark as sent' }).click();
      await expect(page.getByText('This quote is locked.')).toBeVisible();
      await expectAccessible(page, 'locked quote');
    });

    test('nothing scrolls sideways', async ({ page }) => {
      await importQuote(page, longQuote);
      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.goto(`/#/quote/${longQuote.id}`);
      await expect(page.getByLabel('Quote title')).toBeVisible();
      expect(await overflow()).toBeLessThanOrEqual(0);
    });
  });
}
