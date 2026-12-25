import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  chooseBackup,
  chooseOutput,
  importQuote,
  importWorkspace,
  openLines,
  openOutput,
} from './actions';
import { compactQuote, extremeQuote, longQuote, shortQuote } from './fixtures';
import type { Quote } from '../src/domain/quote';

/** Two revisions in which everything differs, once with ordinary and once with extreme content. */
const revisionsOf = (before: Quote, after: Quote): Quote[] => [
  { ...before, id: 'before', number: after.number, revision: 1, status: 'approved' },
  { ...after, id: 'after', revision: 2, status: 'draft' },
];

const OPEN_PANEL = 'div:has(> [aria-expanded="true"])';
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** `within` limits the scan, for a panel that covers a part of the page. */
async function expectAccessible(page: Page, state: string, within = 'html') {
  const { violations } = await new AxeBuilder({ page })
    .include(within)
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
  ['phone', { width: 360, height: 780 }],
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

      await button(page, 'Backups').click();
      await expectAccessible(page, 'backups', OPEN_PANEL);
      await page.keyboard.press('Escape');
      for (const name of ['New quote', 'Import', 'Back up', 'Settings'] as const) {
        if (name === 'Import' || name === 'Back up') await chooseBackup(page, name);
        else await button(page, name).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expectAccessible(page, `dialog: ${name}`);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
      }
    });

    test('the library meets WCAG 2.2 AA', async ({ page }) => {
      await importQuote(page, compactQuote);
      await page.goto('/#/library/clients');
      await expect(page.getByText('No saved clients yet')).toBeVisible();
      await expectAccessible(page, 'empty library');

      await page.goto(`/#/quote/${compactQuote.id}`);
      await button(page, 'Save to library').click();
      await expect(page.getByRole('status')).toContainText('was saved');
      await button(page, 'Choose from library').click();
      await expectAccessible(page, 'client picker');
      await page.keyboard.press('Escape');
      await openLines(page);
      // At the top, the bar that stays there covers no field.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await expectAccessible(page, 'details of the lines');
      await page
        .getByRole('button', { name: /^Save to catalog/ })
        .first()
        .click();
      await expect(page.getByRole('status')).toContainText('was saved');

      await chooseOutput(page, 'Save as template');
      await expectAccessible(page, 'dialog: save as template');
      await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status').last()).toContainText('was saved');
      await chooseOutput(page, 'Save as template');
      await expect(page.getByText('You already have a template of this name.')).toBeVisible();
      await expectAccessible(page, 'dialog: template of the same name');
      await page.keyboard.press('Escape');

      for (const [tab, name] of [
        ['clients', /Mavi Liman/],
        ['catalog', /iş paketi/],
        ['templates', /müşteri portalı/],
      ] as const) {
        await page.goto(`/#/library/${tab}`);
        await expect(page.getByRole('row', { name })).toBeVisible();
        await expectAccessible(page, tab);
        await page.getByRole('row', { name }).getByRole('button').click();
        await expectAccessible(page, `dialog: ${tab}`);
        await page.keyboard.press('Escape');
      }

      await page.goto('/#/');
      await button(page, 'New quote').click();
      await page.getByRole('radio', { name: /müşteri portalı/ }).check();
      await expectAccessible(page, 'dialog: new quote from an own template');
    });

    test('the form meets WCAG 2.2 AA', async ({ page }) => {
      await importQuote(page, compactQuote);
      await page.goto(`/#/quote/${compactQuote.id}`);
      await expect(page.getByLabel('Quote title')).toBeVisible();
      await expectAccessible(page, 'form');

      const price = page.getByLabel('Unit price (TRY)').first();
      await page.getByLabel('Quote title').fill('');
      await page.getByLabel('Share (%)').first().fill('1');
      await button(page, 'Missing: 1').click();
      await expect(page.getByText('The quote has no title.')).toBeVisible();
      await expectAccessible(page, 'what is missing', OPEN_PANEL);
      await page.keyboard.press('Escape');
      await openOutput(page);
      await expectAccessible(page, 'what to get out of a quote', OPEN_PANEL);
      await page.keyboard.press('Escape');

      await price.fill('12a');
      await expect(price).toHaveAttribute('aria-invalid', 'true');
      await expectAccessible(page, 'invalid number');
    });

    test('a new quote meets WCAG 2.2 AA, folded up and unfolded', async ({ page }) => {
      const check = async (state: string) => {
        await page.evaluate(() => {
          window.scrollTo(0, 0);
        });
        await expectAccessible(page, state);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect.soft(overflow, state).toBeLessThanOrEqual(0);
      };
      await page.goto('/');
      await button(page, 'New quote').click();
      await button(page, 'Create quote').click();
      await expect(page.getByLabel('Quote title')).toBeVisible();
      await check('folded up');
      for (const part of [
        'Discount and withholding',
        'Delivery schedule',
        'Payment plan',
        'Notes and terms',
      ]) {
        await button(page, `Add: ${part}`).click();
      }
      await button(page, 'Enter for this quote only: Sender').click();
      await check('unfolded');
    });

    test('the welcome screen and the samples meet WCAG 2.2 AA and do not scroll sideways', async ({
      page,
    }) => {
      const check = async (state: string) => {
        await expectAccessible(page, state);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect.soft(overflow, state).toBeLessThanOrEqual(0);
      };
      await page.goto('/');
      await expect(button(page, 'New quote')).toBeVisible();
      await check('welcome');
      await button(page, 'Explore with sample data').click();
      await expect(page.getByRole('row')).toHaveCount(5);
      await check('list');
      for (const hash of ['overview', 'library/catalog', 'quote/sample-quote-4-r1']) {
        await page.goto(`/#/${hash}`);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await check(hash);
      }
      await button(page, 'Clear sample data').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await check('dialog');
    });

    test('preview, summary and sending meet WCAG 2.2 AA', async ({ page }) => {
      await importQuote(page, compactQuote);
      await page.goto(`/#/quote/${compactQuote.id}`);
      await button(page, 'Preview').click();
      await expect(page.locator('section .doc-page').first()).toBeVisible();
      await expectAccessible(page, 'preview');
      await button(page, 'Summary & Margin').click();
      await expectAccessible(page, 'summary');

      await chooseOutput(page, 'Download interactive HTML');
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectAccessible(page, 'dialog: HTML file');
      await page.keyboard.press('Escape');

      await button(page, 'Mark as sent').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectAccessible(page, 'send dialog');
      await page.getByRole('dialog').getByRole('button', { name: 'Mark as sent' }).click();
      await expect(page.getByText(/^Sent quotes are locked/)).toBeVisible();
      await expectAccessible(page, 'locked quote');
    });

    test('the other document designs meet WCAG 2.2 AA', async ({ page }) => {
      await importQuote(page, compactQuote);
      await page.goto(`/#/quote/${compactQuote.id}`);
      await button(page, 'Preview').click();
      for (const design of ['Minimal', 'Corporate']) {
        await page.getByRole('radio', { name: design }).check();
        await expect(page.locator('section .doc-page').first()).toHaveAttribute(
          'data-design',
          design.toLowerCase(),
        );
        await expectAccessible(page, `preview: ${design}`);
      }
    });

    test('comparison and overview meet WCAG 2.2 AA and do not scroll sideways', async ({
      page,
    }) => {
      const pairs = [
        revisionsOf(
          { ...longQuote, number: 'X-1' },
          { ...compactQuote, withholding: { enabled: false, rateBps: 0 } },
        ),
        revisionsOf(compactQuote, extremeQuote),
      ];
      await page.goto('/#/overview');
      await expect(page.getByText('There are no quotes yet.')).toBeVisible();
      await expectAccessible(page, 'empty overview');
      for (const [index, quotes] of pairs.entries()) {
        const today = new Date().toISOString().slice(0, 10);
        const soon = { ...shortQuote, id: `soon-${index}`, validUntil: today };
        await importWorkspace(page, [
          ...quotes.map((quote) => ({ ...quote, id: `${quote.id}-${index}` })),
          soon,
        ]);
        for (const path of [`compare/before-${index}/after-${index}`, 'overview']) {
          await page.goto(`/#/${path}`);
          await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
          await expectAccessible(page, path);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          ).toBeLessThanOrEqual(0);
        }
        await page.goto('/#/');
      }
    });

    test('nothing scrolls sideways', async ({ page }) => {
      const expectNoOverflow = async () => {
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          page.url(),
        ).toBeLessThanOrEqual(0);
      };
      // The first has endless words and wide amounts, and here also two status badges.
      await importWorkspace(page, [
        { ...extremeQuote, id: 'sent', number: 'TKL-2026-008', status: 'sent' },
        extremeQuote,
        { ...longQuote, number: 'TKL-2026-009' },
      ]);
      await expectNoOverflow();
      for (const { id } of [longQuote, extremeQuote]) {
        await page.goto(`/#/quote/${id}`);
        await expect(page.getByLabel('Quote title')).toBeVisible();
        await expectNoOverflow();
      }
      await button(page, 'Save to library').click();
      await openLines(page);
      await expectNoOverflow();
      await page
        .getByRole('button', { name: /^Save to catalog/ })
        .first()
        .click();
      await chooseOutput(page, 'Save as template');
      await page.getByRole('dialog').getByLabel('Template name').fill('W'.repeat(100));
      await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
      for (const tab of ['clients', 'catalog', 'templates']) {
        await page.goto(`/#/library/${tab}`);
        await expect(page.getByRole('row')).toHaveCount(2);
        await expectNoOverflow();
      }
    });
  });
}
