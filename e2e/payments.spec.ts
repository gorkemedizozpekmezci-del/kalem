import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createWorkspaceBackup } from '../src/domain/backup';
import type { Job } from '../src/domain/job';
import type { Quote } from '../src/domain/quote';
import { buildAccount, buildJob } from '../src/domain/testing/builders';
import { DEFAULT_SETTINGS, EMPTY_WORKSPACE } from '../src/domain/workspace';
import { chooseOutput, download, importFile } from './actions';
import { compactQuote, extremeQuote, SECRET_PATTERN } from './fixtures';
import { readPdf, readPreview } from './pdf';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });

const stages: Quote['paymentStages'] = [
  { id: 'first', label: 'Peşinat', shareBps: 4_000, due: { kind: 'acceptance' } },
  { id: 'last', label: 'Teslimde', shareBps: 6_000, due: { kind: 'date', date: '2026-03-01' } },
];
const approved: Quote = {
  ...compactQuote,
  id: 'job',
  number: 'TKL-2026-003',
  revision: 1,
  status: 'approved',
  sentAt: compactQuote.updatedAt,
  decidedAt: compactQuote.updatedAt,
  paymentStages: stages,
};
const profile = { ...DEFAULT_SETTINGS.profile, bankAccounts: { TRY: buildAccount() } };

const setUp = (page: Page, quotes: Quote[], jobs: Job[] = [], withBank = true) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup(
        {
          ...EMPTY_WORKSPACE,
          quotes,
          jobs,
          settings: withBank ? { ...DEFAULT_SETTINGS, profile } : DEFAULT_SETTINGS,
        },
        '2026-01-05T09:00:00.000Z',
      ),
    ),
  );

test('payments are marked, dated and taken back, and the overview follows', async ({ page }) => {
  await setUp(page, [approved]);
  await page
    .getByRole('row', { name: /TKL-2026-003/ })
    .getByRole('button')
    .first()
    .click();
  await button(page, 'Open payments').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Payments' })).toBeFocused();

  const sheet = page.locator('section .doc-page');
  const first = page.getByRole('listitem').filter({ hasText: 'Peşinat' });
  await expect(sheet).toContainText('Fatura değildir, resmî fatura yerine geçmez.');
  await button(page, 'Mark as paid: Peşinat').click();
  const date = page.getByLabel('Paid on: Peşinat');
  await expect(date).toBeFocused();
  await expect(first).toContainText('Paid');
  await date.fill('2026-02-03');
  await expect(sheet).toContainText('3 Şub 2026');
  await page.reload();
  await expect(date).toHaveValue('2026-02-03');

  await page.goto('/#/overview');
  const card = page.locator('section').filter({ has: page.getByText('Payments received') });
  const amountOf = (label: string) =>
    card.locator(`dt:has-text("${label}") + dd`).first().innerText();
  const number = (text: string) => Number(text.replace(/[^0-9.]/g, ''));
  const [total, received, remaining] = [
    number(await amountOf('Total payable')),
    number(await amountOf('Received')),
    number(await amountOf('Remaining')),
  ];
  expect(received).toBeCloseTo(total * 0.4, 1);
  expect(received + remaining).toBeCloseTo(total, 2);
  // Known to the client anyway, so it stays while costs are hidden.
  await button(page, 'Hide costs').click();
  await expect(card).toBeVisible();

  await page.goto('/#/payments/TKL-2026-003');
  await button(page, 'Remove mark: Peşinat').click();
  await expect(button(page, 'Mark as paid: Peşinat')).toBeFocused();
  await button(page, 'Undo').click();
  await expect(date).toHaveValue('2026-02-03');
});

test('a date can be typed without being interrupted', async ({ page, context }) => {
  await setUp(page, [approved]);
  await page.goto('/#/payments/TKL-2026-003');
  await button(page, 'Mark as paid: Peşinat').click();
  const date = page.getByLabel('Paid on: Peşinat');
  await expect(date).toBeFocused();
  const hasDateField = await date.evaluate((input: HTMLInputElement) => input.type === 'date');
  test.skip(!hasDateField, 'WebKit on Windows shows a text field instead, unlike current Safari.');

  // Browsers differ in when they go on to the month, so a field without the app is the measure.
  const other = await context.newPage();
  await other.setContent(`<input type="date" max="9999-12-31" value="${await date.inputValue()}">`);
  const plain = other.locator('input');
  await plain.focus();
  await other.keyboard.type('04052026');
  await other.keyboard.press('Tab');
  const expected = await plain.inputValue();
  await other.close();

  await page.bringToFront();
  await expect(date).toBeFocused();
  await page.keyboard.type('04052026');
  await page.keyboard.press('Tab');
  await expect(date).toHaveValue(expected);
});

test('a revision with a lower total shows an overpayment and never a negative rest', async ({
  page,
}) => {
  const paidAll = buildJob({
    id: approved.number,
    payments: stages.map(({ id }) => ({
      ...{ id, stageId: id, paidOn: '2026-02-03' },
      received: { amount: 9_000_00, currency: 'TRY' as const },
    })),
  });
  await setUp(page, [approved], [paidAll]);
  await page.goto('/#/payments/TKL-2026-003');
  const sheet = page.locator('section .doc-page');
  await expect(sheet).toContainText('Fazla ödeme');
  await expect(sheet).toContainText(/Kalan tutar\s*₺0,00/);
  await expect(page.locator('main')).not.toContainText(/[-−](₺|TRY)|(₺|TRY\s?)[-−]/);
  await expect(page.getByRole('button', { name: /^Mark as paid/ })).toHaveCount(0);
  // Nobody has to know where to pay any more, so nothing is said about the account either.
  await expect(sheet).not.toContainText('IBAN');
  await setUp(page, [approved], [paidAll], false);
  await page.goto('/#/payments/TKL-2026-003');
  await expect(sheet).toContainText('Fazla ödeme');
  await expect(page.getByText(/have no TRY account/)).toHaveCount(0);
});

test(
  'the summary prints like its preview, without anything internal',
  { tag: '@pdf' },
  async ({ page }) => {
    await setUp(page, [approved]);
    await page.goto('/#/payments/TKL-2026-003');
    await button(page, 'Mark as paid: Peşinat').click();
    await expect(page.getByLabel('Paid on: Peşinat')).toBeVisible();
    for (const text of ['Ödeme Özeti', 'TR33 0006 1005 1978 6457 8413 26', 'Kalan tutar']) {
      await expect(page.locator('section .doc-page')).toContainText(text);
    }
    const preview = await readPreview(page);
    const { pages, title } = await readPdf(
      await page.pdf({ preferCSSPageSize: true, printBackground: false }),
    );
    expect(pages.map(({ text }) => text)).toEqual(
      preview.map((chars) => chars.map(({ char }) => char).join('')),
    );
    expect(pages.map(({ size }) => size)).toEqual([[210, 297]]);
    expect(title).toContain('TKL-2026-003 - Ödeme Özeti');
    const all = pages.map(({ text }) => text).join('');
    expect(all).not.toMatch(SECRET_PATTERN);
    expect(all).not.toMatch(/proforma|KDV|TASLAK|maliyet|marj/i);
    // Under the title and at the bottom of the page.
    expect(all.split('Faturadeğildir,resmîfaturayerinegeçmez.')).toHaveLength(3);
  },
);

test('the bank account is shown in a quote only when asked for', async ({ page }) => {
  const draft: Quote = { ...approved, status: 'draft', sentAt: null, decidedAt: null };
  await setUp(page, [draft], [], false);
  await page.goto('/#/quote/job');
  await button(page, 'Open settings').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Account holder')).toBeFocused();
  await dialog.getByLabel('IBAN').fill('TR33 0006 1005 1978 6457 8413 27');
  await expect(dialog.getByText('This is not a valid IBAN.')).toBeVisible();
  await dialog.getByLabel('IBAN').fill('tr330006100519786457841326');
  await expect(dialog.getByText('This is not a valid IBAN.')).toBeHidden();
  await dialog.getByLabel('Account holder').fill('Stüdyo Kalem');
  await button(page, 'Save').click();

  const show = page.getByLabel('Show the bank details in the quote');
  await expect(show).not.toBeChecked();
  await button(page, 'Preview').click();
  const print = page.locator('.doc-print');
  await expect(print).toContainText('Ödeme planı');
  await expect(print).not.toContainText('IBAN');
  if (!(await show.isVisible())) await button(page, 'Edit').click();
  await show.check();
  await expect(print).toContainText('TR33 0006 1005 1978 6457 8413 26');

  // An account is for one currency.
  await page.getByLabel('Currency', { exact: true }).selectOption('EUR');
  await expect(print).not.toContainText('IBAN');
  await expect(page.getByText(/add your EUR account/)).toBeVisible();
});

test('a missing account is pointed out as long as something is open', async ({ page }) => {
  await setUp(page, [approved], [], false);
  await page.goto('/#/payments/TKL-2026-003');
  await expect(page.getByText(/have no TRY account/)).toBeVisible();
});

test('the summary uses the account of today and says when the quote has another', async ({
  page,
}) => {
  const bank = buildAccount({ iban: 'DE89 3704 0044 0532 0130 00' });
  await setUp(page, [{ ...approved, bank }]);
  await page.goto('/#/payments/TKL-2026-003');
  await expect(page.getByText(/differs from the one in the quote/)).toBeVisible();
  await expect(page.locator('section .doc-page')).toContainText('TR33 0006');
  await expect(page.locator('section .doc-page')).not.toContainText('DE89');
});

test('payments travel with the exported quote and go with a deleted one', async ({ page }) => {
  await setUp(page, [approved]);
  await page.goto('/#/quote/job');
  await chooseOutput(page, 'Payment summary');
  await button(page, 'Mark as paid: Peşinat').click();
  await expect(page.getByLabel('Paid on: Peşinat')).toBeVisible();
  await button(page, 'Back to quotes').click();
  await page
    .getByRole('row', { name: /TKL-2026-003/ })
    .getByRole('button')
    .first()
    .click();

  const file = await download(page, async () => {
    await button(page, 'Export as JSON').click();
    await button(page, 'Download file').click();
  });
  const buffer = await readFile(await file.path());
  await button(page, 'Delete quote').click();
  await expect(page.getByRole('dialog')).toContainText('payments noted for it are deleted');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete quote' }).click();
  await expect(page.getByText('TKL-2026-003 deleted.')).toBeVisible();

  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await page.getByRole('banner').getByRole('button', { name: 'Import', exact: true }).click();
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'quote.json', mimeType: 'application/json', buffer });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('status')).toContainText('Import finished');
  await page.goto('/#/payments/TKL-2026-003');
  await expect(page.getByLabel('Paid on: Peşinat')).toBeVisible();
});

for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 360, height: 780 }],
] as const) {
  test(`payments meet WCAG 2.2 AA and do not scroll sideways: ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const extreme: Quote = { ...extremeQuote, number: 'TKL-2026-008', status: 'approved' };
    const wrongBank = buildAccount({ iban: 'TR00 1234' });
    await setUp(page, [{ ...approved, bank: wrongBank }, extreme]);
    for (const number of [approved.number, extreme.number]) {
      await page.goto(`/#/payments/${number}`);
      await page
        .getByRole('button', { name: /^Mark as paid/ })
        .first()
        .click();
      await expect(page.getByRole('button', { name: /^Remove mark/ })).toBeVisible();
      await expectAccessible(page, `payments: ${number}`);
      await expectNoSidewaysScroll(page);
    }
    await page.goto('/#/overview');
    await expect(page.getByText('Payments received')).toBeVisible();
    await expectAccessible(page, 'overview');
    await expectNoSidewaysScroll(page);
    await page.goto('/#/');
    await page
      .getByRole('row', { name: /TKL-2026-003/ })
      .getByRole('button')
      .first()
      .click();
    await expect(button(page, 'Open payments')).toBeVisible();
    await expectAccessible(page, 'details of an approved quote');
    await expectNoSidewaysScroll(page);
    await page.goto('/#/payments/none');
    await expect(page.getByText('Payments are tracked here')).toBeVisible();
    await expectAccessible(page, 'no payments');
  });
}
