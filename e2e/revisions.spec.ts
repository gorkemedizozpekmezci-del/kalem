import { expect, type Page } from '@playwright/test';
import type { Quote } from '../src/domain/quote';
import { importQuote, importWorkspace, openLines } from './actions';
import { compactQuote, SECRET_PATTERN } from './fixtures';
import { test } from './test';

const TODAY = '2026-03-10';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const group = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });

const sent: Quote = {
  ...compactQuote,
  revision: 1,
  status: 'sent',
  sentAt: compactQuote.updatedAt,
  withholding: { enabled: false, rateBps: 2_000 },
};

test('a new revision is compared with the one the client has', async ({ page }) => {
  await importQuote(page, sent);
  const row = page.getByRole('row', { name: new RegExp(sent.title) });
  await row.getByRole('button').click();
  await expect(button(page, 'Compare revisions')).toHaveCount(0);
  await button(page, 'Open new revision').click();

  await page.getByLabel('Quote title').fill('Yeni portal');
  await page.getByLabel('Unit price (TRY)').first().fill('2000');
  await openLines(page);
  await page.getByLabel('Internal unit cost (TRY)').first().fill('1.234,56');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.goto('/#/');
  await button(page, 'Compare revisions').click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Compare revisions');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const general = group(page, 'General');
  await expect(general).toContainText(sent.title);
  await expect(general).toContainText('Yeni portal');
  const items = group(page, 'Line items');
  await expect(items.getByRole('heading', { level: 3 })).toHaveCount(1);
  await expect(items).toContainText('Changed');
  await expect(items).toContainText(/TRY.1,250\.75/);
  await expect(items).toContainText(/TRY.2,000\.00/);
  await expect(group(page, 'Totals')).toContainText('+TRY');

  // Neither the old nor the new cost, although margins are not hidden.
  await expect(button(page, 'Hide costs')).toBeVisible();
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(SECRET_PATTERN);
  expect(text).not.toMatch(/1[.,]234|unit cost|profit/i);
});

test('any two revisions can be chosen, always the older one first', async ({ page }) => {
  const [first, second, third] = [1, 2, 3].map((revision): Quote => ({
    ...sent,
    id: `r${revision}`,
    revision,
    title: `Version ${revision}`,
    currency: revision === 3 ? 'EUR' : 'TRY',
  }));
  if (!first || !second || !third) throw new Error('No revisions');
  await importWorkspace(page, [first, second, third]);
  await page.goto('/#/compare/r2/r3');
  await expect(page.getByText('The currency was changed')).toBeVisible();

  const [older, newer] = [page.getByLabel('Older revision'), page.getByLabel('Newer revision')];
  await expect(older.getByRole('option')).toHaveCount(2);
  await newer.focus();
  await newer.selectOption({ index: 1 });
  // R2 was the older one and cannot be compared with itself, so R1 takes its place.
  await expect(page).toHaveURL(/#\/compare\/r1\/r2$/);
  await expect(newer).toBeFocused();
  await expect(group(page, 'General')).toContainText('Version 1');
  await expect(page.getByText('The currency was changed')).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/r2\/r3$/);

  for (const ids of ['r3/r2', 'r1/r1', 'r1/gone', 'gone/r2']) {
    await page.goto(`/#/compare/${ids}`);
    await expect(page.getByText('This comparison cannot be opened.')).toBeVisible();
  }
});

test('the overview counts, adds up and warns', async ({ page }) => {
  await page.clock.setFixedTime(`${TODAY}T10:00:00`);
  const base: Quote = { ...sent, issueDate: '2026-03-01', validUntil: '2026-05-01' };
  const make = (id: string, overrides: Partial<Quote>): Quote => ({
    ...base,
    id,
    number: `TKL-2026-1${id}`,
    title: `Quote ${id}`,
    ...overrides,
  });
  await importWorkspace(page, [
    make('01', { status: 'approved' }),
    make('02', { status: 'approved', issueDate: '2025-06-01' }),
    make('03', { status: 'rejected' }),
    make('04', { validUntil: '2026-03-11' }),
    make('05', { validUntil: '2026-03-09' }),
    make('06', { currency: 'EUR' }),
    make('07', { number: 'TKL-2026-101', revision: 2, status: 'draft', sentAt: null }),
  ]);
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  const count = (label: RegExp) =>
    page
      .locator('dl > div')
      .filter({ has: page.locator('dt', { hasText: label }) })
      .locator('dd');
  await expect(page.getByRole('heading', { name: 'Quotes: 6' })).toBeVisible();
  await expect(count(/^Approved/)).toHaveText('2');
  await expect(count(/^Awaiting reply/)).toHaveText('2');
  await expect(count(/^Expired/)).toHaveText('1');
  await expect(count(/^Acceptance rate \(2\/3\)/)).toHaveText('67%');
  await expect(page.getByText('1 quote has a draft revision.')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(3);

  const due = group(page, 'Time to follow up');
  await expect(due.getByRole('listitem')).toHaveCount(2);
  await expect(due).toContainText('Expires tomorrow');

  await page.getByLabel('Year of issue').selectOption('2025');
  await expect(page.getByRole('heading', { name: 'Quotes: 1' })).toBeVisible();
  await expect(count(/^Acceptance rate \(1\/1\)/)).toHaveText('100%');
  // About today, whatever year is shown.
  await expect(due.getByRole('listitem')).toHaveCount(2);

  const profit = page.getByText('Profit of approved quotes');
  await expect(profit).toBeVisible();
  await button(page, 'Hide costs').click();
  await expect(profit).toBeHidden();
  await expect(page.locator('main')).not.toContainText(/cost|margin|revenue/i);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Quotes: 6' })).toBeVisible();
  await expect(profit).toBeHidden();

  // What expires first is at the top.
  await due.getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText('TKL-2026-104');
});
