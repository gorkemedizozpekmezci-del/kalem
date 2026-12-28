import { expect, type Page } from '@playwright/test';
import { createWorkspaceBackup } from '../src/domain/backup';
import type { SavedClient } from '../src/domain/library';
import type { Party, Quote } from '../src/domain/quote';
import { buildClient, buildJob } from '../src/domain/testing/builders';
import { EMPTY_WORKSPACE, type Workspace } from '../src/domain/workspace';
import { importFile } from './actions';
import { compactQuote, extremeQuote, SECRET_PATTERN, shortQuote } from './fixtures';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

const MAVI = '#/client/mavi';
const { client: mavi } = compactQuote;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
/** The part of the page under this heading. */
const card = (page: Page, name: string) =>
  page.locator('main section').filter({ has: page.getByRole('heading', { level: 2, name }) });
const quotesOf = (page: Page) => card(page, 'Quotes').last().getByRole('listitem');
const status = (page: Page) => page.getByRole('status');

const quote = (sequence: number, title: string, overrides: Partial<Quote> = {}): Quote => ({
  ...shortQuote,
  id: `q${sequence}`,
  number: `TKL-2026-${String(sequence).padStart(3, '0')}`,
  title,
  client: mavi,
  ...overrides,
});
const someone = (party: Partial<Party>): Party => ({
  ...buildClient().party,
  company: '',
  ...party,
});
const saved = (id: string, party: Party, overrides: Partial<SavedClient> = {}) =>
  buildClient(party, { id, ...overrides });

const start = (page: Page, workspace: Partial<Workspace>) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup({ ...EMPTY_WORKSPACE, ...workspace }, '2026-01-05T09:00:00.000Z'),
    ),
  );

const APPROVED: Partial<Workspace> = {
  quotes: [
    { ...compactQuote, status: 'approved' },
    quote(21, 'Workshop', { status: 'approved' }),
    quote(22, 'Audit', { status: 'rejected' }),
    quote(23, 'Somebody else', { client: someone({ company: 'Other Ltd' }), status: 'approved' }),
  ],
  clients: [saved('mavi', mavi)],
  jobs: [
    buildJob({
      id: compactQuote.number,
      payments: [
        {
          ...{ id: 'p', stageId: null, paidOn: '2026-02-01' },
          received: { amount: 5_000_00, currency: 'TRY' },
        },
      ],
    }),
  ],
};

test('the page of a client has its quotes, what was agreed, and what is left', async ({ page }) => {
  await start(page, APPROVED);
  await page.goto('/#/library/clients');
  const row = page.getByRole('row', { name: /Mavi Liman/ });
  await expect(row.getByRole('cell').last()).toHaveText('3');
  await row.getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(mavi.company);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');

  await expect(quotesOf(page)).toHaveCount(3);
  await expect(page.getByText('Somebody else')).toBeHidden();
  await expect(page.locator('main')).toContainText('Acceptance rate (2/3)');

  // With VAT, and every currency on its own.
  const account = card(page, 'Account (incl. VAT)');
  await expect(account.getByRole('heading', { level: 3 })).toHaveText(['EUR', 'TRY']);
  await expect(account.locator('dl').nth(0).locator('dd')).toHaveText([
    '€150.00',
    '€0.00',
    '€150.00',
  ]);
  await expect(account.locator('dl').nth(1).locator('dd')).toHaveText([
    /12,061\.91$/,
    /5,000\.00$/,
    /7,061\.91$/,
  ]);
  await expect(account.locator('dl').nth(1).locator('dt')).toHaveText([
    'Agreed',
    'Received',
    'Remaining',
  ]);
  // Without VAT.
  const amounts = card(page, 'Quoted amounts (excl. VAT)').getByRole('row');
  await expect(amounts).toHaveCount(3);
  await expect(amounts.nth(2)).toContainText('12,299.55');

  await page.getByRole('link', { name: `Payments: ${compactQuote.title}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Payments' })).toBeFocused();
});

test('it stays when costs are hidden, and never has any', async ({ page }) => {
  await start(page, APPROVED);
  await page.goto(`/${MAVI}`);
  await expect(quotesOf(page)).toHaveCount(3);
  const main = page.locator('main');
  const before = await main.innerText();
  expect(before).not.toMatch(SECRET_PATTERN);
  expect(before).not.toMatch(/profit|margin|cost/i);
  await button(page, 'Hide costs').click();
  await expect(button(page, 'Show all fields')).toBeVisible();
  expect(await main.innerText()).toBe(before);
});

test('a new quote for a client belongs to it, whatever is changed later', async ({ page }) => {
  await start(page, { clients: [saved('mavi', mavi)] });
  await page.goto(`/${MAVI}`);
  await expect(page.getByText('There are no quotes for this client.')).toBeVisible();
  await button(page, 'New quote for this client').click();
  await expect(dialog(page)).toContainText(`New quote: ${mavi.company}`);
  await button(page, 'Create quote').click();
  const company = page.getByLabel('Company').first();
  await expect(company).toHaveValue(mavi.company);

  await page.getByLabel('Quote title').fill('Relaunch');
  for (const field of ['Company', 'Contact name', 'Email', 'Tax number']) {
    await page.getByLabel(field).first().fill('');
  }
  await company.fill('Written differently');
  await page.goto(`/${MAVI}`);
  await expect(quotesOf(page)).toHaveCount(1);
  await expect(quotesOf(page)).toContainText('Relaunch');
  await expect(quotesOf(page)).toContainText('Written differently');
  await page.reload();
  await expect(quotesOf(page)).toContainText('Relaunch');
});

test('what is not certain is only suggested, and the author decides', async ({ page }) => {
  await start(page, {
    quotes: [quote(31, 'By mail', { client: someone({ company: 'M. Liman', email: mavi.email }) })],
    clients: [saved('mavi', mavi)],
  });
  await page.goto(`/${MAVI}`);
  const suggestions = card(page, 'Possibly for this client');
  await expect(suggestions).toContainText('Same email');
  await expect(card(page, 'Account (incl. VAT)')).toHaveCount(0);

  await button(page, 'Add to this client: By mail').click();
  await expect(status(page)).toContainText('“By mail” was added to this client.');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(suggestions).toHaveCount(0);
  await expect(quotesOf(page)).toHaveCount(1);
  await status(page).getByRole('button', { name: 'Undo' }).click();
  await expect(suggestions).toBeVisible();

  await button(page, 'Not this client: By mail').click();
  await expect(suggestions).toHaveCount(0);
  await expect(page.getByText('There are no quotes for this client.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('There are no quotes for this client.')).toBeVisible();

  // Nothing is final: any quote can be added by hand.
  await button(page, 'Add another quote').click();
  await dialog(page).getByRole('searchbox').fill('m. liman');
  await dialog(page)
    .getByRole('button', { name: /By mail/ })
    .click();
  await expect(quotesOf(page)).toContainText('By mail');
});

test('a quote that fits two clients counts for none until one is chosen', async ({ page }) => {
  const other = { ...mavi, name: 'Second contact', email: 'second@example.com' };
  await start(page, {
    quotes: [quote(41, 'Which one')],
    clients: [saved('mavi', mavi), saved('second', other)],
  });
  for (const id of ['mavi', 'second']) {
    await page.goto(`/#/client/${id}`);
    await expect(card(page, 'Possibly for this client')).toContainText('Fits more than one client');
    await expect(quotesOf(page)).toHaveCount(0);
  }
  await button(page, 'Add to this client: Which one').click();
  await expect(quotesOf(page)).toHaveCount(1);
  await page.goto(`/${MAVI}`);
  await expect(page.getByText('There are no quotes for this client.')).toBeVisible();
  await expect(card(page, 'Possibly for this client')).toHaveCount(0);
});

test('choosing another client in a quote moves it, and undoing brings it back', async ({
  page,
}) => {
  const draft = quote(51, 'Moving', { status: 'draft' });
  await start(page, {
    quotes: [draft],
    clients: [
      saved('mavi', mavi, { linkedNumbers: [draft.number] }),
      saved('other', someone({ company: 'Other Ltd' })),
    ],
  });
  const expectQuotes = async (id: string, count: number) => {
    await page.goto(`/#/client/${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(quotesOf(page)).toHaveCount(count);
  };
  const choose = async (name: RegExp) => {
    await page.goto(`/#/quote/${draft.id}`);
    await button(page, 'Choose from library').click();
    await dialog(page).getByRole('button', { name }).click();
    await expect(status(page)).toContainText('was added to this quote');
  };
  await choose(/Other Ltd/);
  await status(page).getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Company').first()).toHaveValue(mavi.company);
  await expectQuotes('mavi', 1);
  await choose(/Other Ltd/);
  await expectQuotes('mavi', 0);
  await expectQuotes('other', 1);

  // Undone with the keyboard, without the notice.
  await choose(/Mavi Liman/);
  await choose(/Other Ltd/);
  await page.getByRole('heading', { level: 1 }).first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByLabel('Company').first()).toHaveValue(mavi.company);
  await expectQuotes('mavi', 1);
  await expectQuotes('other', 0);
});

test('the client of a quote leads to its page, and deleting it back to the list', async ({
  page,
}) => {
  await start(page, APPROVED);
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Audit' }).click();
  await page.getByRole('article').getByRole('link', { name: mavi.company }).click();
  await expect(quotesOf(page)).toHaveCount(3);

  await button(page, 'Edit client').click();
  await dialog(page).getByLabel('Phone').fill('+90 555');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('main')).toContainText('+90 555');

  await button(page, 'Edit client').click();
  await dialog(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No saved clients yet')).toBeVisible();
  await page.goBack();
  await expect(page.getByText(/^This client is not in the library/)).toBeVisible();
  await expectAccessible(page, 'client that is gone');
  await status(page).getByRole('button', { name: 'Undo' }).click();
  await expect(quotesOf(page)).toHaveCount(3);

  await page.goto('/#/');
  await page.getByRole('button', { name: 'Somebody else' }).click();
  await expect(page.getByRole('article')).toContainText('Other Ltd');
  await expect(page.getByRole('article').getByRole('link', { name: 'Other Ltd' })).toHaveCount(0);
});

for (const [device, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 320, height: 700 }],
] as const) {
  test(`meets WCAG 2.2 AA and does not scroll sideways on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const huge = { ...extremeQuote.client, taxNumber: '9'.repeat(150) + '1'.repeat(150) };
    await start(page, {
      quotes: [
        { ...extremeQuote, client: huge, number: 'TKL-2026-061', status: 'approved' },
        quote(62, 'M'.repeat(200), {
          client: someone({ company: 'W'.repeat(300), email: huge.email }),
        }),
        quote(63, 'Short', { client: huge, status: 'approved', currency: 'USD' }),
      ],
      clients: [saved('huge', huge), saved('new', someone({ name: 'New' }))],
    });
    await page.goto('/#/client/new');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('New');
    await expectAccessible(page, 'client without quotes');
    await page.goto('/#/client/huge');
    await expect(card(page, 'Possibly for this client')).toBeVisible();
    await expect(quotesOf(page)).toHaveCount(2);
    await expectAccessible(page, 'client');
    await expectNoSidewaysScroll(page);
    for (const name of ['New quote for this client', 'Add another quote']) {
      await button(page, name).click();
      await expect(dialog(page)).toBeVisible();
      await expectAccessible(page, `dialog: ${name}`);
      const overflow = await page
        .locator('dialog, dialog .overflow-y-auto')
        .evaluateAll((parts) => parts.map((part) => part.scrollWidth - part.clientWidth));
      expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
      await page.keyboard.press('Escape');
    }
  });
}
