import { expect, type Page } from '@playwright/test';
import { createWorkspaceBackup } from '../src/domain/backup';
import { buildCatalogItem, buildClient } from '../src/domain/testing/builders';
import { EMPTY_WORKSPACE } from '../src/domain/workspace';
import type { Quote } from '../src/domain/quote';
import { importFile } from './actions';
import { compactQuote, extremeQuote, SECRET_PATTERN, shortQuote } from './fixtures';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

/** Costs that would be noticed anywhere. */
const SECRET_COST = 777_31;
const approved: Quote = { ...compactQuote, status: 'approved' };
const draft: Quote = {
  ...shortQuote,
  ...{ id: 'draft', number: 'TKL-2026-050', title: 'Işıklı tabela', status: 'draft' },
  sentAt: null,
};

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const palette = (page: Page) => page.getByRole('dialog', { name: 'Search or run a command' });
const field = (page: Page) => palette(page).getByRole('combobox');
const option = (page: Page, name: string | RegExp) => palette(page).getByRole('option', { name });
const active = (page: Page) => palette(page).getByRole('option', { selected: true });

/** WebKit says that it runs on a Mac, wherever it does. */
const shortcut = async (page: Page) =>
  (await page.evaluate(() => navigator.userAgent.includes('Mac'))) ? 'Meta+k' : 'Control+k';
async function open(page: Page) {
  await page.keyboard.press(await shortcut(page));
  await expect(field(page)).toBeFocused();
}
/** In full screen, some browsers take the first one to leave it. */
async function escape(page: Page) {
  await expect(async () => {
    await page.keyboard.press('Escape');
    // Not by its role, which it already loses a moment before it is gone.
    await expect(page.locator('dialog')).toHaveCount(0, { timeout: 500 });
  }).toPass();
}
async function choose(page: Page, query: string) {
  await open(page);
  await field(page).fill(query);
  await page.keyboard.press('Enter');
  await expect(palette(page)).toHaveCount(0);
}

const start = (page: Page) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup(
        {
          ...EMPTY_WORKSPACE,
          quotes: [approved, draft],
          clients: [buildClient({ company: 'Çınar Kahve', name: 'Mert Doğan' })],
          catalog: [buildCatalogItem({ title: 'Afiş tasarımı', unitCost: SECRET_COST })],
        },
        '2026-01-05T09:00:00.000Z',
      ),
    ),
  );

test('finds things from anywhere, with the keyboard alone', async ({ page }) => {
  await start(page);
  await open(page);
  await expect(active(page)).toHaveText('New quote');
  await page.keyboard.press('ArrowUp');
  // Around the corner to the last one, which has to come into view.
  const last = palette(page).getByRole('option').last();
  await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(field(page)).toHaveAttribute(
    'aria-activedescendant',
    (await last.getAttribute('id')) ?? '',
  );
  await page.keyboard.press('ArrowDown');
  await expect(active(page)).toHaveText('New quote');
  await expect(active(page)).toBeInViewport({ ratio: 1 });

  await field(page).fill('isikli');
  await expect(active(page)).toContainText('Işıklı tabela');
  await field(page).fill('nothing like this');
  await expect(palette(page).getByText('Nothing matches.')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette(page)).toBeVisible();
  await escape(page);

  await choose(page, 'ışıklı');
  await expect(page).toHaveURL(/#\/quote\/draft$/);
  await expect(page.getByRole('heading', { level: 1, name: draft.number })).toBeFocused();
  await choose(page, 'cinar');
  await expect(page).toHaveURL(/#\/client\//);
  await choose(page, 'payments');
  await expect(page).toHaveURL(new RegExp(`#/payments/${approved.number}$`));
  await choose(page, 'scorecard:');
  await expect(page).toHaveURL(new RegExp(`#/job/${approved.number}$`));
  await choose(page, 'hourly');
  await expect(page).toHaveURL(/#\/library\/rate$/);
});

test('opens the dialogs of the app from any page, and gives the focus back', async ({ page }) => {
  await start(page);
  await page.goto('/#/library/clients');
  await button(page, 'Search').click();
  await option(page, 'New quote').click();
  await expect(page.getByRole('dialog', { name: 'New quote' })).toBeVisible();
  await escape(page);
  await expect(button(page, 'Search')).toBeFocused();

  for (const [query, name] of [
    ['read reply', 'Read a client’s reply'],
    ['download report', 'Download report'],
    ['settings', 'Settings'],
    ['afis', 'Edit catalog item'],
  ] as const) {
    await choose(page, query);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveCount(1);
    await expect(dialog.getByRole('heading', { level: 2 })).toContainText(name);
    await escape(page);
  }
  await choose(page, 'profit scorecards');
  await expect(page.getByRole('radio', { name: 'Profit and scorecards' })).toBeChecked();
  await escape(page);

  await choose(page, 'türkçe');
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
});

test('knows what can be done with the open quote', async ({ page }) => {
  await start(page);
  await open(page);
  await expect(palette(page).getByRole('group', { name: 'This quote' })).toHaveCount(0);
  await escape(page);

  await page.goto(`/#/quote/${draft.id}`);
  await expect(page.getByRole('heading', { level: 1, name: draft.number })).toBeVisible();
  await open(page);
  await expect(
    palette(page).getByRole('group', { name: 'This quote' }).getByRole('option'),
  ).toHaveText(['Negotiation desk', 'Presentation', 'Save as PDF / Print']);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: /TKL-2026-050/ })).toBeVisible();
  await escape(page);

  // Printed once the palette is out of the way.
  await page.evaluate(() => {
    window.print = () => {
      document.title = `dialogs: ${document.querySelectorAll('dialog[open]').length}`;
    };
  });
  await choose(page, 'pdf');
  await expect(page).toHaveTitle('dialogs: 0');
});

test('stays closed behind a dialog, the presentation and printing', async ({ page }) => {
  await start(page);
  await page.goto(`/#/quote/${draft.id}`);
  const keys = await shortcut(page);
  await button(page, 'Settings').click();
  await page.keyboard.press(keys);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(palette(page)).toHaveCount(0);
  await escape(page);

  await choose(page, 'presentation');
  await expect(button(page, 'Close presentation')).toBeVisible();
  await page.keyboard.press(keys);
  await expect(palette(page)).toHaveCount(0);
  await escape(page);

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.keyboard.press(keys);
  await expect(palette(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await open(page);
  await page.emulateMedia({ media: 'print' });
  await expect(palette(page)).toBeHidden();
});

test('has nothing internal in it while costs are hidden, and never a cost', async ({ page }) => {
  await start(page);
  await page.goto(`/#/quote/${draft.id}`);
  await open(page);
  await field(page).fill('afis');
  await expect(active(page)).toHaveText('Afiş tasarımı TRY 100.00');
  await expect(palette(page)).not.toContainText(SECRET_PATTERN);
  await escape(page);

  await choose(page, 'hide costs');
  await expect(button(page, 'Show all fields')).toBeVisible();
  await open(page);
  await expect(palette(page)).not.toContainText(/negotiation|hourly|scorecard|profit|margin|cost/i);
  for (const query of ['negotiation', 'hourly', 'scorecard', 'profit', 'cost', '777']) {
    await field(page).fill(query);
    await expect(palette(page).getByText('Nothing matches.'), query).toBeVisible();
  }
  await field(page).fill('payments');
  await expect(option(page, /^Payments:/)).toBeVisible();
});

for (const [device, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['phone', { width: 320, height: 640 }],
] as const) {
  test(`meets WCAG 2.2 AA on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await importFile(
      page,
      JSON.stringify(
        createWorkspaceBackup(
          { ...EMPTY_WORKSPACE, quotes: [extremeQuote, approved] },
          '2026-01-05T09:00:00.000Z',
        ),
      ),
    );
    await expectNoSidewaysScroll(page);
    await button(page, 'Search').click();
    await expectAccessible(page, 'palette');
    await field(page).fill('tkl');
    await expect(palette(page).getByRole('option').first()).toBeVisible();
    await expectAccessible(page, 'palette with results');
    const overflow = await palette(page).evaluate((element) =>
      [element, ...element.querySelectorAll('[role=listbox]')].map(
        (part) => part.scrollWidth - part.clientWidth,
      ),
    );
    expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
    await field(page).fill('nothing like this');
    await expectAccessible(page, 'palette without results');
    await palette(page).getByRole('button', { name: 'Close' }).click();
    await expect(button(page, 'Search')).toBeFocused();
  });
}
