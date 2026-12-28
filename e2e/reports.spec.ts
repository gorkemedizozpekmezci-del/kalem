import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createWorkspaceBackup } from '../src/domain/backup';
import type { Quote } from '../src/domain/quote';
import { buildJob } from '../src/domain/testing/builders';
import { EMPTY_WORKSPACE, type Workspace } from '../src/domain/workspace';
import { download, importFile } from './actions';
import { compactQuote, extremeQuote, SECRET_PATTERN, shortQuote } from './fixtures';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const report = (page: Page, name: string) => dialog(page).getByRole('radio', { name });

const start = (page: Page, workspace: Partial<Workspace>) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup({ ...EMPTY_WORKSPACE, ...workspace }, '2026-01-05T09:00:00.000Z'),
    ),
  );

const approved: Quote = {
  ...compactQuote,
  title: '=1+1; Şantiye',
  client: { ...compactQuote.client, taxNumber: '0123456789' },
  status: 'approved',
};
const WORK: Partial<Workspace> = {
  quotes: [approved, { ...shortQuote, issueDate: '2025-06-01', validUntil: '2025-07-01' }],
  jobs: [
    buildJob({
      id: approved.number,
      payments: [
        {
          ...{ id: 'p', stageId: null, paidOn: '2027-02-01' },
          received: { amount: 5_000_00, currency: 'TRY' },
        },
      ],
    }),
  ],
};

async function open(page: Page) {
  await page.goto('/#/overview');
  await button(page, 'Download report').click();
  await expect(dialog(page)).toBeVisible();
}

/** Downloads what is chosen, from a dialog that is open. */
async function save(page: Page) {
  const file = await download(page, async () => {
    if (!(await dialog(page).isVisible())) await button(page, 'Download report').click();
    await button(page, 'Download file').click();
  });
  const bytes = await readFile(await file.path());
  await expect(page.getByText(`Report prepared: ${file.suggestedFilename()}`)).toBeVisible();
  return { name: file.suggestedFilename(), bytes, text: bytes.toString('utf8') };
}

test('the list of quotes follows the choices, in the format of the interface language', async ({
  page,
}) => {
  await start(page, WORK);
  await open(page);
  await expect(dialog(page).getByText('Rows: 2')).toBeVisible();
  await dialog(page).getByLabel('Status').selectOption('Expired');
  await expect(dialog(page).getByText('Rows: 1')).toBeVisible();
  await dialog(page).getByLabel('Year of issue').selectOption('2026');
  await expect(dialog(page).getByText('Nothing matches this choice.')).toBeVisible();
  await expect(button(page, 'Download file')).toBeDisabled();
  await dialog(page).getByLabel('Status').selectOption('All');

  const { name, bytes, text } = await save(page);
  expect(name).toBe('kalem-quotes-2026.csv');
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const [head, row, end] = text.split('\r\n');
  expect(head).toContain('Quote no.,Quote title,Client,Tax number,Status');
  // The title is text and not a formula, and the first digit of the tax number is still there.
  expect(row).toContain(`TKL-2026-003-R2,"'=1+1; Şantiye",${approved.client.company},'0123456789`);
  expect(row).toContain('TRY,12299.55');
  expect(end).toBe('');
  expect(text).not.toMatch(SECRET_PATTERN);

  await button(page, 'TR Türkçe').click();
  await button(page, 'Rapor indir').click();
  await expect(report(page, 'Türkçe Excel')).toBeChecked();
  const turkish = await download(page, () => button(page, 'Dosyayı indir').click());
  expect(turkish.suggestedFilename()).toBe('kalem-teklifler-tum-yillar.csv');
  const content = await readFile(await turkish.path(), 'utf8');
  expect(content).toContain('Teklif no;Teklif başlığı;Müşteri');
  expect(content).toContain('TRY;12299,55');
});

test('it starts with the filter of the list and the year of the overview', async ({ page }) => {
  await start(page, WORK);
  await page.getByRole('combobox', { name: 'Filter by status' }).selectOption('approved');
  await page.getByRole('link', { name: 'Overview' }).click();
  await page.getByLabel('Year of issue').selectOption('2026');
  await button(page, 'Download report').click();
  await expect(dialog(page).getByLabel('Status')).toHaveValue('approved');
  await expect(dialog(page).getByLabel('Year of issue')).toHaveValue('2026');
  await expect(dialog(page).getByText('Rows: 1')).toBeVisible();
});

test('the ledger goes by the day of payment and always says what is left', async ({ page }) => {
  await start(page, WORK);
  await open(page);
  await report(page, 'Payment ledger').check();
  await expect(dialog(page).getByLabel('Status')).toHaveCount(0);
  await dialog(page).getByLabel('Year of payment').selectOption('2027');
  await expect(dialog(page).getByText('Rows: 2')).toBeVisible();
  const { name, text } = await save(page);
  expect(name).toBe('kalem-payments-2027.csv');
  const rows = text.split('\r\n');
  expect(rows[1]).toMatch(/^2027-02-01,Payment,.*,TRY,5000\.00,$/);
  expect(rows[2]).toMatch(/^\d{4}-\d\d-\d\d,Remaining,.*,TRY,,7061\.91$/);
  expect(text).not.toMatch(SECRET_PATTERN);
});

test('the profit report warns first, and is not there while costs are hidden', async ({ page }) => {
  await start(page, WORK);
  await open(page);
  const warning = dialog(page).getByText(/^Contains internal cost information/);
  await expect(warning).toBeHidden();
  await report(page, 'Profit and scorecards').check();
  await expect(warning).toBeVisible();
  const { name, text } = await save(page);
  expect(name).toBe('kalem-profit-internal-use-all-years.csv');
  expect(text).toContain('Estimated cost');
  expect(text.split('\r\n')).toHaveLength(3);

  await button(page, 'Hide costs').click();
  await button(page, 'Download report').click();
  await expect(dialog(page).getByRole('radio', { name: 'Payment ledger' })).toBeVisible();
  await expect(report(page, 'Profit and scorecards')).toHaveCount(0);
  await expect(dialog(page)).not.toContainText(/profit|cost|margin/i);
});

test('samples are only in a report as long as there is nothing else', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Explore with sample data').click();
  await expect(page.getByRole('row')).toHaveCount(6);
  await open(page);
  await expect(dialog(page).getByText('Rows: 5')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/#/');
  await button(page, 'New quote').click();
  await button(page, 'Create quote').click();
  await page.getByLabel('Quote title').fill('My own');
  await open(page);
  await expect(dialog(page).getByText('Rows: 1')).toBeVisible();
  const { text } = await save(page);
  expect(text).toContain('My own');
  expect(text).not.toContain('SAMPLE');
});

for (const [device, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 320, height: 700 }],
] as const) {
  test(`the dialog meets WCAG 2.2 AA on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await start(page, { quotes: [extremeQuote, { ...approved, number: 'TKL-2026-008' }] });
    await open(page);
    for (const name of ['List of quotes', 'Payment ledger', 'Profit and scorecards']) {
      await report(page, name).check();
      await expectAccessible(page, `report: ${name}`);
      const overflow = await page
        .locator('dialog, dialog .overflow-y-auto')
        .evaluateAll((parts) => parts.map((part) => part.scrollWidth - part.clientWidth));
      expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
    }
    await page.keyboard.press('Escape');
    await expect(button(page, 'Download report')).toBeFocused();
    await expectNoSidewaysScroll(page);
  });
}
