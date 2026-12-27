import { expect, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { toClientQuote } from '../src/domain/client-quote';
import { createI18n } from '../src/i18n';
import { designSchema, type Quote } from '../src/domain/quote';
import { encodeReply, fingerprintOf } from '../src/domain/reply-code';
import { applyChoice } from '../src/domain/editing';
import { chooseOutput, download, importQuote, importWorkspace, openOutput } from './actions';
import { compactQuote, inPackages, longQuote, packagedQuote, SECRET_PATTERN } from './fixtures';
import { readPdf, readPreview, readTags } from './pdf';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

test.use({ viewport: { width: 1440, height: 900 } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sheets = (page: Page) => page.locator('section .doc-page');
const part = (page: Page, name: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });
const table = (page: Page) => sheets(page).getByRole('table').first();

async function open(page: Page, quote: Quote) {
  await importQuote(page, quote);
  await page.goto(`/#/quote/${quote.id}`);
  await expect(sheets(page).first()).toBeVisible();
}

test('a quote is split into packages, and every total follows', async ({ page }) => {
  const plain: Quote = {
    ...packagedQuote,
    packages: null,
    sections: packagedQuote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => ({ ...item, packageIds: null })),
    })),
  };
  await open(page, plain);
  await button(page, 'Add: Packages').click();
  const panel = part(page, 'Packages');
  // The client reads them, so they are in the language of the quote.
  await expect(panel.getByLabel('Name of package 1')).toHaveValue('Temel');
  await expect(panel.getByLabel('Name of package 3')).toHaveValue('Kapsamlı');

  const second = page.getByRole('group', { name: /^Packages: / }).nth(1);
  await second.getByLabel('Temel').uncheck();
  const row = table(page).getByRole('row').filter({ hasText: 'Keşif ve tasarım, iş paketi 3' });
  await expect(row.getByRole('cell')).toHaveText([/iş paketi 3/, '–', 'Dahil', 'Dahil']);
  // It is still there with its amount, although it does not count in the smallest package.
  await panel.getByLabel('Package used for totals').selectOption('Temel');
  await expect(
    sheets(page).getByRole('heading', { name: 'Kapsam ve fiyatlar: Temel' }),
  ).toBeVisible();

  await second.getByLabel('Standart').uncheck();
  await second.getByLabel('Kapsamlı').uncheck();
  await expect(second).toContainText('In no package');
  await expect(row).toHaveCount(0);
  await second.getByLabel('Kapsamlı').check();

  await panel.getByRole('button', { name: 'Delete: Standart' }).click();
  await expect(table(page).getByRole('columnheader')).toHaveText(['Kalem', 'Temel', 'Kapsamlı']);
  await expect(panel.getByRole('button', { name: 'Delete: Temel' })).toBeDisabled();
  await button(page, 'Remove packages').click();
  await expect(sheets(page).first()).not.toContainText('Temel');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(second.getByLabel('Temel')).not.toBeChecked();
});

for (const design of designSchema.options)
  test(
    `the comparison of packages is printed in words and lines: ${design}`,
    { tag: '@pdf' },
    async ({ page }) => {
      const quote = inPackages(longQuote);
      await open(page, { ...quote, brand: { ...quote.brand, design } });
      const preview = await readPreview(page);
      const data = await page.pdf({
        preferCSSPageSize: true,
        printBackground: false,
        tagged: true,
      });
      const { pages } = await readPdf(data);
      expect(pages.map(({ text }) => text)).toEqual(
        preview.map((chars) => chars.map(({ char }) => char).join('')),
      );
      expect(pages.map(({ text }) => text).join('')).not.toMatch(SECRET_PATTERN);
      const fills = await sheets(page)
        .locator('.doc-packages, .doc-packages *')
        .evaluateAll((elements) => [
          ...new Set(elements.map((element) => getComputedStyle(element).backgroundColor)),
        ]);
      expect(fills).toEqual(['rgba(0, 0, 0, 0)']);

      // A real table, with its columns again on every page that it reaches.
      const tables = (await readTags(data)).pages
        .flat()
        .filter(({ role }) => role === 'Table')
        .map(({ children }) => children.filter(({ role }) => role === 'TR'))
        .filter(
          ([head]) => head?.children.length === 4 && /Temel/.test(head.children[1]?.text ?? ''),
        );
      expect(tables.length).toBeGreaterThan(1);
      const { packages } = toClientQuote(quote);
      const { formatMoney } = createI18n('tr');
      const dense = (text: string) => text.replace(/\s/g, '');
      for (const [head, ...rows] of tables) {
        expect(head?.children.map(({ role }) => role)).toEqual(['TH', 'TH', 'TH', 'TH']);
        expect(head?.children.map(({ text }) => dense(text))).toEqual([
          ...['Kalem', 'Temel', 'ÖnerilenStandart', 'Kapsamlı'],
        ]);
        for (const { children } of rows) {
          expect(children.every(({ role }) => role === 'TD')).toBe(true);
          expect([4, 1]).toContain(children.length);
        }
      }
      expect(
        tables
          .at(-1)
          ?.at(-1)
          ?.children.map(({ text }) => dense(text)),
      ).toEqual([
        'Ödenecektutar',
        ...(packages?.tiers ?? []).map(({ totals }) => dense(formatMoney(totals.payable, 'TRY'))),
      ]);
    },
  );

test('revisions are compared across all packages, without costs', async ({ page }) => {
  const sent: Quote = { ...packagedQuote, status: 'sent', sentAt: packagedQuote.updatedAt };
  const [section, ...others] = packagedQuote.sections;
  const [first, second, third] = section?.items ?? [];
  if (!section || !first || !second || !third) throw new Error('No lines');
  const items = [first, { ...second, packageIds: null }, { ...third, unitPrice: 5_000_00 }];
  const draft: Quote = {
    ...packagedQuote,
    ...{ id: 'next', revision: 2, sections: [{ ...section, items }, ...others] },
  };
  await importWorkspace(page, [sent, draft]);
  await page.goto(`/#/compare/${sent.id}/${draft.id}`);
  const lines = part(page, 'Line items');
  await expect(lines.getByRole('heading', { level: 3 })).toHaveCount(2);
  await expect(lines).toContainText('Standart, Kapsamlı');
  await expect(lines).toContainText('All packages');
  // The new price is that of a line which is not in the package the totals are about.
  await expect(lines).toContainText(/TRY.5,000\.00/);
  const tiers = part(page, 'Packages').getByRole('heading', { level: 3 });
  await expect(tiers).toHaveText([/Temel/, /Kapsamlı/]);
  expect(await page.locator('main').innerText()).not.toMatch(SECRET_PATTERN);
  await expectAccessible(page, 'comparison of packages');
});

test('a template keeps the packages', async ({ page }) => {
  await open(page, packagedQuote);
  await chooseOutput(page, 'Save as template');
  await page.getByLabel('Template name').fill('Üç paket');
  await page.getByRole('radio', { name: 'Reset prices' }).check();
  await button(page, 'Save').click();
  await expect(page.getByRole('status').last()).toContainText('was saved');
  await page.goto('/#/library/templates');
  await expect(page.locator('main')).toContainText('Packages: Temel, Standart, Kapsamlı');

  await page.goto('/#/');
  await button(page, 'New quote').click();
  await page.getByRole('dialog').getByRole('radio', { name: 'Üç paket' }).check();
  await button(page, 'Create quote').click();
  await expect(page.getByLabel('Name of package 2')).toHaveValue('Standart');
  const memberships = page.getByRole('group', { name: /^Packages: / }).nth(2);
  await expect(memberships.getByRole('checkbox', { checked: true })).toHaveCount(1);
});

for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 360, height: 780 }],
] as const) {
  test(`packages meet WCAG 2.2 AA and do not scroll sideways: ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const long = 'W'.repeat(40);
    const { packages } = packagedQuote;
    if (!packages) throw new Error('No packages');
    const tiers = packages.tiers.map((tier) => ({ ...tier, name: long }));
    await importWorkspace(page, [
      packagedQuote,
      {
        ...packagedQuote,
        ...{ id: 'sent', number: 'TKL-2026-006', packages: { ...packages, tiers } },
        ...{ status: 'approved', acceptedPackageId: packages.defaultId },
        ...{ sentAt: packagedQuote.updatedAt, decidedAt: packagedQuote.updatedAt },
      },
    ]);
    for (const id of ['packaged', 'sent']) {
      await page.goto(`/#/quote/${id}`);
      const edit = page.getByRole('button', { name: 'Edit', exact: true });
      if (await edit.isVisible()) await edit.click();
      await expect(part(page, 'Packages')).toBeVisible();
      await expectAccessible(page, `editor: ${id}`);
      await expectNoSidewaysScroll(page);
      await page.getByRole('button', { name: 'Summary & Margin' }).first().click();
      await expect(page.getByRole('heading', { name: /^Totals: / })).toBeVisible();
      await expectAccessible(page, `margins: ${id}`);
      await expectNoSidewaysScroll(page);
    }
    await page.goto('/#/');
    await page
      .getByRole('row', { name: /TKL-2026-006/ })
      .getByRole('button')
      .first()
      .click();
    await expect(page.getByText('Accepted package')).toBeVisible();
    await expectAccessible(page, 'details');
    await expectNoSidewaysScroll(page);
  });
}

const { formatMoney } = createI18n('tr');
const sentQuote: Quote = {
  ...packagedQuote,
  status: 'sent',
  sentAt: packagedQuote.updatedAt,
  validUntil: '2099-01-01',
};
const optionIds = packagedQuote.sections.flatMap(({ items }) =>
  items.filter(({ inclusion }) => inclusion !== 'included').map(({ id }) => id),
);
/** What the app itself says when this package and these options count. */
const clientOf = (quote: Quote, packageId: string, chosen: string[]) =>
  toClientQuote(applyChoice(quote, { packageId, optionIds: chosen }));

let folder = '';
test.beforeEach(async () => {
  // Not the folder for results: Chrome cannot open paths over 260 characters on Windows.
  folder = await mkdtemp(join(tmpdir(), 'kalem-'));
});
test.afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** Opens the file of the quote on the screen like a client, without a network. */
async function openFile(page: Page) {
  const saved = await download(page, async () => {
    await chooseOutput(page, 'Download interactive HTML');
    await page.getByRole('dialog').getByRole('button', { name: 'Download' }).click();
  });
  const path = join(folder, 'quote.html');
  await saved.saveAs(path);
  expect(await readFile(path, 'utf8')).not.toMatch(SECRET_PATTERN);
  const file = await page.context().newPage();
  const problems: string[] = [];
  file.on('console', (message) => problems.push(message.text()));
  file.on('pageerror', (error) => problems.push(error.message));
  file.on('request', (request) => {
    if (!/^(file|data):/.test(request.url())) problems.push(request.url());
  });
  await file.goto(pathToFileURL(path).href);
  return { file, problems };
}

async function expectAmounts(file: Page, packageId: string, chosen: string[]) {
  const { totals, paymentStages, currency } = clientOf(sentQuote, packageId, chosen);
  const money = (amount: number) => formatMoney(amount, currency);
  await expect(file.locator('[data-totals] dd').last()).toHaveText(money(totals.payable));
  await expect(file.locator('[data-payable]')).toHaveText(money(totals.payable));
  const shown = await file.locator('[data-totals] dd').allTextContents();
  for (const amount of [
    totals.netTotal,
    totals.grandTotal,
    ...totals.taxes.map((tax) => tax.amount),
  ])
    expect(shown).toContain(money(amount));
  expect(await file.locator('[data-payment]').allTextContents()).toEqual(
    paymentStages.map(({ amount }) => money(amount)),
  );
  expect(await file.locator('[data-tier-payable]').allTextContents()).toEqual(
    (sentQuote.packages?.tiers ?? []).map(({ id }) =>
      money(clientOf(sentQuote, id, chosen).totals.payable),
    ),
  );
}

test('the client chooses a package in the file, and the reply approves it', async ({ page }) => {
  await open(page, sentQuote);
  const { file, problems } = await openFile(page);
  const tier = (name: string) => file.getByRole('radio', { name: new RegExp(`^${name}`) });
  await expect(tier('Standart')).toBeChecked();
  await expect(file.getByRole('heading', { name: 'Kapsam ve fiyatlar: Standart' })).toBeVisible();
  await expectAmounts(file, 'standart', []);
  await expect(file.getByRole('checkbox')).toHaveCount(0);

  await tier('Kapsamlı').check();
  await expect(file.getByRole('heading', { name: 'Bu pakette olmayanlar' })).toBeHidden();
  await expectAmounts(file, 'kapsamlı', []);
  await file.getByRole('checkbox').check();
  await expectAmounts(file, 'kapsamlı', optionIds);
  // An option of the large package does not count in the small one, but it stays ticked.
  await tier('Temel').check();
  await expect(file.getByRole('heading', { name: 'Bu pakette olmayanlar' })).toBeVisible();
  await expectAmounts(file, 'temel', optionIds);

  await file.getByRole('radio', { name: 'Bu hâliyle kabul ediyorum' }).check();
  const message = await file.locator('[data-summary]').inputValue();
  expect(message).toContain('Seçilen paket: Temel');
  await expectAccessible(file, 'file with packages');
  await file.setViewportSize({ width: 320, height: 700 });
  await expectNoSidewaysScroll(file);
  await expectAccessible(file, 'file with packages on a phone');
  expect(problems).toEqual([]);
  await file.close();

  await button(page, 'Read reply').click();
  await page.getByLabel('The client’s message').fill(message);
  await button(page, 'Read it').click();
  await expect(page.getByText('The client accepts the Temel package.')).toBeVisible();
  await expectAccessible(page, 'reply');
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as approved' }).click();
  await expect(sheets(page).getByRole('table').first()).toContainText('Seçilen');
  await expect(
    sheets(page).getByRole('heading', { name: 'Kapsam ve fiyatlar: Temel' }),
  ).toBeVisible();
});

test('the file is complete without scripts', async ({ page, browser }) => {
  await open(page, sentQuote);
  const { file } = await openFile(page);
  const url = file.url();
  const context = await browser.newContext({ javaScriptEnabled: false });
  const still = await context.newPage();
  await still.goto(url);
  await expect(still.getByRole('radio', { name: /^Standart/ })).toBeChecked();
  await expect(still.getByRole('radio', { name: /^Temel/ })).toBeDisabled();
  await expect(still.getByText('Bu görünümde seçim yapılamıyor.')).toBeVisible();
  await expect(still.getByRole('heading', { name: 'Bu pakette olmayanlar' })).toBeVisible();
  await expect(still.getByRole('listitem').filter({ hasText: 'iş paketi 9' })).toHaveCount(2);
  await context.close();
});

test('an approval by hand asks for the package, and going back forgets it', async ({ page }) => {
  await open(page, sentQuote);
  const dialog = page.getByRole('dialog', { name: 'Which package was approved?' });
  await button(page, 'Mark as approved').click();
  await expect(dialog.getByRole('radio', { name: 'Standart' })).toBeChecked();
  await expectAccessible(page, 'approval');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(button(page, 'Mark as approved')).toBeVisible();

  await button(page, 'Mark as approved').click();
  await dialog.getByRole('radio', { name: 'Kapsamlı' }).check();
  await dialog.getByRole('button', { name: 'Mark as approved' }).click();
  const scope = (name: string) =>
    sheets(page).getByRole('heading', { name: `Kapsam ve fiyatlar: ${name}` });
  await expect(scope('Kapsamlı')).toBeVisible();
  await button(page, 'Mark as sent').click();
  await expect(scope('Standart')).toBeVisible();
  await button(page, 'Mark as approved').click();
  await expect(dialog.getByRole('radio', { name: 'Standart' })).toBeChecked();
});

test('packages are compared live in the presentation and applied as one step', async ({ page }) => {
  await open(page, packagedQuote);
  await openOutput(page);
  await button(page, 'Presentation').click();
  const show = page.getByRole('dialog', { name: packagedQuote.title });
  const money = (id: string, chosen: string[]) =>
    formatMoney(clientOf(packagedQuote, id, chosen).totals.payable, 'TRY');
  await expect(show.getByRole('status')).toContainText(money('standart', []));
  await expect(button(page, 'Apply choice')).toHaveCount(0);
  await show.getByRole('radio', { name: /^Kapsamlı/ }).check();
  await expect(show.getByRole('status')).toContainText(`Kapsamlı · `);
  await show.getByRole('checkbox').check();
  await expect(show.getByRole('status')).toContainText(money('kapsamlı', optionIds));
  expect(await show.innerText()).not.toMatch(SECRET_PATTERN);
  await expectAccessible(page, 'presentation');
  await page.setViewportSize({ width: 360, height: 780 });
  await expectAccessible(page, 'presentation on a phone');
  await expectNoSidewaysScroll(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await button(page, 'Apply choice').click();
  const chosenDefault = part(page, 'Packages').getByLabel('Package used for totals');
  await expect(chosenDefault).toHaveValue('kapsamlı');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(chosenDefault).toHaveValue('standart');
});

test('the desk shows what the shared discount does to every package', async ({ page }) => {
  await open(page, { ...packagedQuote, discount: null });
  await button(page, 'Summary & Margin').click();
  await button(page, 'Negotiation desk').click();
  const desk = page.getByRole('dialog');
  const others = desk.locator('section').filter({ hasText: 'The same discount in the other' });
  await expect(others.getByRole('listitem')).toHaveCount(2);
  await expect(others).toContainText('Temel');
  const before = await others.getByRole('listitem').first().innerText();
  await desk.getByLabel('Discount (%)').fill('10');
  await expect(others.getByRole('listitem').first()).toContainText('now ');
  expect(await others.getByRole('listitem').first().innerText()).not.toBe(before);
  await desk.getByLabel('Package on the desk').selectOption('Temel');
  await expect(others).toContainText('Standart');
  await expect(others).not.toContainText('Temel');
  await desk.getByLabel('Discount (%)').fill('50');
  await expect(desk.getByText(/Also becomes optional in: /).first()).toBeVisible();
  await expectAccessible(page, 'desk');
  await page.setViewportSize({ width: 360, height: 780 });
  await expectAccessible(page, 'desk on a phone');
  await expectNoSidewaysScroll(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await desk.getByRole('button', { name: 'Apply discount' }).click();
  // The package on the desk was only looked at.
  await expect(page.getByRole('heading', { name: 'Totals: Standart' })).toBeVisible();
  await button(page, 'Hide costs').click();
  await expect(button(page, 'Negotiation desk')).toHaveCount(0);
});

test('the slider covers a fixed discount that is more than half of a smaller package', async ({
  page,
}) => {
  const [small] = packagedQuote.packages?.tiers ?? [];
  if (!small) throw new Error('No package');
  const { subtotal } = clientOf(packagedQuote, small.id, []).totals;
  const amount = Math.round(subtotal * 0.8);
  await open(page, { ...packagedQuote, discount: { kind: 'amount', amount } });
  await button(page, 'Summary & Margin').click();
  await button(page, 'Negotiation desk').click();
  const desk = page.getByRole('dialog');
  const slider = desk.getByRole('slider');
  await expect(slider).toHaveAttribute('max', '5000');
  await desk.getByLabel('Package on the desk').selectOption('Temel');
  await expect(slider).toHaveAttribute('max', '10000');
  await expect(slider).toHaveValue('8000');
});

test('a reply for another package is pointed out even if both have the same name', async ({
  page,
}) => {
  const { packages } = sentQuote;
  if (!packages) throw new Error('No package');
  const quote: Quote = {
    ...sentQuote,
    status: 'approved',
    decidedAt: sentQuote.updatedAt,
    acceptedPackageId: 'standart',
    packages: { ...packages, tiers: packages.tiers.map((tier) => ({ ...tier, name: 'Paket' })) },
  };
  const readReply = async (packageIndex: number) => {
    const code = encodeReply({
      decision: 'accept',
      chosen: optionIds.map(() => false),
      fingerprint: await fingerprintOf(toClientQuote(quote)),
      packageIndex,
    });
    await page.goto('/#/');
    await button(page, 'Read reply').click();
    await page.getByLabel('The client’s message').fill(code);
    await button(page, 'Read it').click();
  };
  const warning = page.getByText('This quote is already approved with the Paket package.');
  // Sent quotes offer it in the editor, and the list does so for all of them.
  await importWorkspace(page, [quote, { ...compactQuote, status: 'sent' }]);
  await readReply(0);
  await expect(warning).toBeVisible();
  await page.reload();
  await readReply(1);
  await expect(page.getByText('The client accepts the Paket package.')).toBeVisible();
  await expect(warning).toHaveCount(0);
});

test('the discount field warns when a smaller package cannot take the discount', async ({
  page,
}) => {
  const [small] = packagedQuote.packages?.tiers ?? [];
  if (!small) throw new Error('No package');
  const { subtotal } = clientOf(packagedQuote, small.id, []).totals;
  await open(page, { ...packagedQuote, discount: { kind: 'amount', amount: subtotal + 1 } });
  await expect(page.getByText('The discount is larger than the amount')).toBeVisible();
});
