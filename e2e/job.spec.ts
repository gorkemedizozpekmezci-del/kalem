import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createWorkspaceBackup } from '../src/domain/backup';
import type { Job } from '../src/domain/job';
import type { Quote } from '../src/domain/quote';
import { buildItem, buildJob, buildQuote, buildSection } from '../src/domain/testing/builders';
import { DEFAULT_SETTINGS, EMPTY_WORKSPACE } from '../src/domain/workspace';
import { chooseOutput, download, importFile } from './actions';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

test.use({ viewport: { width: 1440, height: 900 } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const NUMBER = 'TKL-2026-001';

const items = [
  buildItem({ id: 'design', title: 'Tasarım', quantityMilli: 10_000, unitCost: 40_00 }),
  buildItem({
    ...{ id: 'build', title: 'Kurulum', unit: 'day', quantityMilli: 2_000 },
    ...{ unitPrice: 800_00, unitCost: 320_00 },
  }),
  buildItem({ id: 'license', title: 'Lisans', unit: 'fixed', unitPrice: 500_00, unitCost: 100_00 }),
];
const approved = buildQuote({
  ...{ id: 'job', number: NUMBER, title: 'Web sitesi', status: 'approved' },
  sections: [buildSection(items)],
});
const draft = buildQuote({
  ...{ id: 'new', number: 'TKL-2026-099', title: 'Yeni iş' },
  sections: [buildSection([buildItem()])],
});
/** Completed jobs that took 13 hours instead of 10. */
const history = Array.from({ length: 5 }, (_, index) => {
  const number = `TKL-2025-00${index + 1}`;
  return {
    quote: buildQuote({
      ...{ id: `old-${index}`, number, title: `Eski iş ${index + 1}`, status: 'approved' },
      sections: [buildSection([buildItem({ id: 'old', quantityMilli: 10_000 })])],
    }),
    job: buildJob({
      id: number,
      actuals: [{ itemId: 'old', time: { quantityMilli: 13_000, unit: 'hour' }, extraCost: null }],
      completedOn: `2025-05-0${index + 1}`,
    }),
  };
});

const setUp = (page: Page, quotes: Quote[], jobs: Job[] = [], settings = DEFAULT_SETTINGS) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup(
        { ...EMPTY_WORKSPACE, quotes, jobs, settings },
        '2026-01-05T09:00:00.000Z',
      ),
    ),
  );

const line = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const card = (page: Page) =>
  page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Estimate and reality' }) });
const row = (page: Page, name: string) =>
  card(page).getByRole('row', { name: new RegExp(`^${name}`) });
const figure = (page: Page, name: string) => card(page).locator(`dt:text-is("${name}") + dd`);

test('what the work took is compared with the estimate', async ({ page }) => {
  await setUp(page, [approved]);
  await page
    .getByRole('row', { name: new RegExp(NUMBER) })
    .getByRole('button')
    .first()
    .click();
  await button(page, 'Project scorecard').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Project scorecard' })).toBeFocused();
  await expect(card(page)).toContainText('Once you enter time or costs');

  await line(page, 'Tasarım').getByLabel('Time spent (hours)').fill('15');
  await expect(row(page, 'Time')).toContainText('+50%');
  // Named, instead of an amount per hour that is too high.
  await expect(card(page).getByRole('listitem')).toHaveText(['Kurulum', 'Lisans']);
  await expect(card(page)).not.toContainText('per hour (excl');
  await line(page, 'Kurulum').getByLabel('Time spent (days)').pressSequentially('2.5');
  await line(page, 'Lisans').getByLabel('Time spent (hours)').fill('0');
  await line(page, 'Lisans').getByLabel('Extra cost (TRY)').fill('50');

  await button(page, 'Add unplanned work').click();
  await expect(page.getByLabel('Description')).toBeFocused();
  await page.keyboard.type('Taşıma');
  await expect(page.getByLabel('Description')).toHaveValue('Taşıma');
  await line(page, 'Taşıma').getByLabel('Time spent (hours)').fill('5');
  await line(page, 'Taşıma').getByLabel('Cost (TRY)').fill('60');

  const check = async () => {
    // 15 x 40 + 2.5 x 320 + 100 + 50 + 60 over 15 + 20 + 0 + 5 hours.
    await expect(row(page, 'Internal cost')).toContainText(/1,140\.00.*1,610\.00.*\+41\.23%/);
    await expect(row(page, 'Net profit')).toContainText(/1,960\.00.*1,490\.00.*-23\.98%/);
    await expect(figure(page, 'Total time spent')).toHaveText('40 hours');
    await expect(figure(page, 'Of which unplanned')).toHaveText('5 hours');
    await expect(figure(page, 'Revenue per hour (excl. VAT)')).toContainText('77.50');
    await expect(figure(page, 'Profit per hour')).toContainText('37.25');
  };
  await check();
  await page.reload();
  await check();

  await button(page, 'Delete: Taşıma').click();
  await expect(button(page, 'Add unplanned work')).toBeFocused();
  await expect(figure(page, 'Total time spent')).toHaveText('35 hours');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await check();

  await page.getByLabel('Job completed').check();
  await expect(page.getByLabel('Completed on')).toHaveValue(/^\d{4}-\d\d-\d\d$/);
  await expect(card(page)).toContainText('at least 5 completed jobs with their time entered (1/5');
  await line(page, 'Tasarım').getByLabel('Time spent (hours)').fill('');
  await expect(card(page)).toContainText('Not part of the calibration');

  // A shorter day means fewer hours for the same days.
  await line(page, 'Tasarım').getByLabel('Time spent (hours)').fill('15');
  await button(page, 'Settings').click();
  await page.getByLabel('Hours in a working day').fill('6');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(figure(page, 'Total time spent')).toHaveText('35 hours');
});

test('hours of zero give no amount per hour', async ({ page }) => {
  await setUp(page, [approved]);
  await page.goto(`/#/job/${NUMBER}`);
  for (const name of ['Tasarım', 'Kurulum', 'Lisans']) {
    await line(page, name)
      .getByLabel(/^Time spent/)
      .fill('0');
  }
  await expect(card(page)).toContainText('no amounts per hour, as the time spent is 0');
  await expect(card(page)).not.toContainText(/NaN|∞|Infinity/);
});

test('new quotes say how good the estimates were, and hiding costs removes all of it', async ({
  page,
}) => {
  const quotes = [draft, ...history.map(({ quote }) => quote)];
  const jobs = history.map(({ job }) => job);
  await setUp(page, quotes, jobs.slice(0, 4));
  await page.goto('/#/quote/new');
  await expect(page.getByText('(4/5 so far)')).toBeVisible();

  await page.goto(`/#/job/TKL-2025-005`);
  await page.getByLabel('Time spent (hours)').fill('13');
  await page.getByLabel('Job completed').check();
  await page.goto('/#/quote/new');
  const note = page.getByText(
    'Your last 5 completed jobs took 30% longer than estimated (median).',
  );
  await expect(note).toBeVisible();
  await expectAccessible(page, 'editor with a calibration note');
  // Not in what the client gets.
  await expect(page.locator('section .doc-page')).not.toContainText('30%');
  await button(page, 'Hide costs').click();
  await expect(note).toHaveCount(0);
  await button(page, 'Show all fields').click();

  await page.goto('/#/overview');
  await expect(note).toBeVisible();
  await expect(page.locator('main a[href^="#/job/"]')).toHaveCount(5);
  await expectAccessible(page, 'overview');
  await button(page, 'Hide costs').click();
  await expect(page.getByText('Your time estimates')).toHaveCount(0);

  await page.goto('/#/job/TKL-2025-001');
  await expect(page.getByText('closed while costs are hidden')).toBeVisible();
  await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/13|Eski iş/);
  await page.goto('/#/');
  await page
    .getByRole('row', { name: /TKL-2025-001/ })
    .getByRole('button')
    .first()
    .click();
  await expect(button(page, 'Open payments')).toBeVisible();
  await expect(button(page, 'Project scorecard')).toHaveCount(0);
  // The warning says that something goes, but not that there are costs.
  await button(page, 'Delete quote').click();
  await expect(page.getByRole('dialog')).toContainText('payments and other notes about this job');
  await expect(page.getByRole('dialog')).not.toContainText(/cost|time/i);
});

test('nothing that was noted gets into what the client receives', async ({ page }) => {
  const secret = { amount: 424_242, currency: 'TRY' as const };
  const time = { quantityMilli: 98_765, unit: 'hour' as const };
  const job = buildJob({
    id: NUMBER,
    actuals: [{ itemId: 'design', time, extraCost: secret }],
    unplanned: [{ id: 'u', label: 'GİZLİ-İŞ', time, cost: secret }],
    completedOn: '2026-05-06',
  });
  const SECRET = /4[.,]?242[.,]?42|424242|98[.,]?765|GİZLİ-İŞ|unplanned|completedOn/;
  await setUp(page, [approved], [job]);
  await page.goto('/#/quote/job');
  await expect(page.locator('section .doc-page')).not.toContainText(SECRET);
  const file = await download(page, async () => {
    await chooseOutput(page, 'Download interactive HTML');
    await page.getByRole('dialog').getByRole('button', { name: 'Download' }).click();
  });
  expect(await readFile(await file.path(), 'utf8')).not.toMatch(SECRET);
  await page.reload();
  await chooseOutput(page, 'Presentation');
  const presentation = page.getByRole('dialog', { name: 'Web sitesi' });
  await expect(presentation).toContainText('Tasarım');
  await expect(presentation).not.toContainText(SECRET);
  await page.goto(`/#/payments/${NUMBER}`);
  await expect(page.locator('section .doc-page')).toContainText('Ödeme Özeti');
  expect(await page.content()).not.toMatch(SECRET);
});

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 320, height: 700 }],
] as const) {
  test(`the scorecard meets WCAG 2.2 AA and does not scroll sideways: ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const [first] = history;
    if (!first) throw new Error('No job');
    const long = { ...items[0], id: 'long', title: 'W'.repeat(300) } as (typeof items)[number];
    const quote = { ...approved, sections: [buildSection([...items, long])] };
    const job = buildJob({
      id: NUMBER,
      actuals: [
        { itemId: 'design', time: { quantityMilli: 15_000, unit: 'hour' }, extraCost: null },
        { itemId: 'build', time: null, extraCost: { amount: 999_999_999_99, currency: 'TRY' } },
        { itemId: 'removed', time: null, extraCost: { amount: 5_00, currency: 'EUR' } },
      ],
      unplanned: [{ id: 'u', label: 'U'.repeat(300), time: null, cost: null }],
      completedOn: '2026-05-06',
    });
    await setUp(page, [quote, first.quote], [job, first.job]);
    await page.goto(`/#/job/${NUMBER}`);
    await expect(card(page)).toContainText('another currency');
    await expect(card(page)).toContainText('Not part of the calibration');
    await expectAccessible(page, 'scorecard');
    await expectNoSidewaysScroll(page);
    await page.goto('/#/overview');
    await expect(page.getByText('(1/5 so far)')).toBeVisible();
    await expectAccessible(page, 'overview');
    await expectNoSidewaysScroll(page);
  });
}
