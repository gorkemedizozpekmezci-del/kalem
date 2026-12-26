import { expect, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { computePricing } from '../src/domain/pricing';
import type { Quote } from '../src/domain/quote';
import { createI18n } from '../src/i18n';
import { chooseOutput, download, importQuote, importWorkspace } from './actions';
import { compactQuote, SECRET_PATTERN } from './fixtures';
import { test } from './test';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const topBar = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

const [section] = compactQuote.sections;
const [item] = section?.items ?? [];
if (!section || !item) throw new Error('The test quote has no line');

const sent: Quote = {
  ...compactQuote,
  revision: 1,
  status: 'sent',
  sentAt: compactQuote.updatedAt,
  validUntil: '2099-01-01',
  sections: [
    {
      ...section,
      items: [
        item,
        { ...item, id: 'seo', title: 'SEO', unitPrice: 777_77, inclusion: 'optional' },
        { ...item, id: 'care', title: 'Bakım', inclusion: 'optional-selected' },
      ],
    },
  ],
};

let folder = '';
test.beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'kalem-'));
});
test.afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** Downloads the file of the open quote, opens it like a client and returns what gets copied. */
async function answer(page: Page, decision: string, work?: (file: Page) => Promise<void>) {
  const saved = await download(page, async () => {
    await chooseOutput(page, 'Download interactive HTML');
    await dialog(page).getByRole('button', { name: 'Download' }).click();
  });
  const path = join(folder, 'quote.html');
  await saved.saveAs(path);
  const file = await page.context().newPage();
  await file.goto(pathToFileURL(path).href);
  await work?.(file);
  await file.getByRole('radio', { name: decision }).check();
  await button(file, 'Yanıtı kopyala').click();
  await expect(file.locator('[data-copy-status]')).toContainText('Yanıt kopyalandı.');
  const message = await file.locator('[data-summary]').inputValue();
  await file.close();
  return message;
}

async function read(page: Page, message: string) {
  await button(page, 'Read reply').click();
  await page.getByLabel('The client’s message').fill(message);
  await button(page, 'Read it').click();
}

test('a choice made in the file becomes a draft of the next revision', async ({ page }) => {
  await importQuote(page, sent);
  await page.goto(`/#/quote/${sent.id}`);
  const message = await answer(page, 'Bu hâliyle kabul ediyorum', async (file) => {
    await expect(file.getByRole('group', { name: 'Bu teklif için kararınız' })).toBeVisible();
    // Without a decision there is no code, and copying says so instead of losing it silently.
    await expect(file.locator('[data-summary]')).not.toHaveValue(/KLM-/);
    await button(file, 'Yanıtı kopyala').click();
    await expect(file.locator('[data-copy-status]')).toHaveText('Önce kararınızı seçin.');
    await expect(file.getByRole('radio').first()).toBeFocused();
    await file.getByRole('checkbox', { name: /SEO/ }).check();
    await file.getByRole('checkbox', { name: /Bakım/ }).uncheck();
  });
  expect(message).toMatch(
    /\nYanıt: Bu hâliyle kabul ediyorum\n[\s\S]*\nYanıt kodu: KLM(-\w{1,4})+$/,
  );

  await read(page, `Merhaba, olur.\n\n${message}\n\nİyi çalışmalar`);
  await expect(dialog(page)).toContainText('The client accepts with other optional items.');
  await expect(dialog(page).getByText('The client accepts')).toBeFocused();
  await expect(dialog(page)).toContainText('Added: SEO');
  await expect(dialog(page)).toContainText('Left out: Bakım');
  await expect(dialog(page)).toContainText('The code does not prove who replied.');
  // The amounts are the app's own, for exactly this choice.
  const expected: Quote = {
    ...sent,
    sections: sent.sections.map((part) => ({
      ...part,
      items: part.items.map((line) => {
        if (line.inclusion === 'included') return line;
        return { ...line, inclusion: line.id === 'seo' ? 'optional-selected' : 'optional' };
      }),
    })),
  };
  const { formatMoney } = createI18n('en');
  await expect(dialog(page)).toContainText(
    formatMoney(computePricing(expected).payable, sent.currency),
  );
  expect(await dialog(page).innerText()).not.toMatch(SECRET_PATTERN);
  expect(await dialog(page).innerText()).not.toMatch(/margin|profit|unit cost/i);

  await button(page, `Create draft ${sent.number}-R2`).click();
  await expect(topBar(page, `${sent.number}-R2`)).toBeVisible();
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();
  // Only as a draft: the version the client knows is still the one that was sent.
  await page.goto('/#/');
  await expect(page.getByRole('row', { name: new RegExp(sent.title) })).toContainText('Draft');
});

test('a quote accepted as sent is approved from the list', async ({ page }) => {
  await importQuote(page, sent);
  await page.goto(`/#/quote/${sent.id}`);
  const message = await answer(page, 'Bu hâliyle kabul ediyorum');
  await page.goto('/#/');
  await read(page, message);
  await expect(dialog(page)).toContainText('The client accepts the quote as you sent it.');
  await dialog(page).getByRole('button', { name: 'Mark as approved' }).click();
  await expect(page.getByRole('status')).toContainText('marked as approved');
  await expect(page.getByRole('row', { name: new RegExp(sent.title) })).toContainText('Approved');

  // The same message once more changes nothing.
  await read(page, message);
  await expect(dialog(page)).toContainText('already marked as approved');
  await expect(dialog(page).getByRole('button', { name: /Mark|Create/ })).toHaveCount(0);
});

test('asking for changes opens a draft, also without optional lines', async ({ page }) => {
  const plain = {
    ...compactQuote,
    revision: 1,
    status: 'sent',
    sentAt: compactQuote.updatedAt,
  } as const;
  await importQuote(page, { ...plain, validUntil: '2020-01-01', issueDate: '2020-01-01' });
  await page.goto(`/#/quote/${plain.id}`);
  const message = await answer(page, 'Değişiklik istiyorum');
  await read(page, message);
  await expect(dialog(page)).toContainText('The client would like changes.');
  await expect(dialog(page)).toContainText('The quote was valid until');
  await button(page, `Create draft ${plain.number}-R2`).click();
  await expect(topBar(page, `${plain.number}-R2`)).toBeVisible();
});

test('says why a reply does not fit, and keeps what was pasted', async ({ page }) => {
  const other: Quote = { ...sent, id: 'other', number: 'TKL-2026-777', title: 'Another one' };
  await importWorkspace(page, [sent, other]);
  await page.goto(`/#/quote/${sent.id}`);
  const message = await answer(page, 'Bu hâliyle kabul ediyorum');

  await read(page, 'Teşekkürler, kabul ediyoruz.');
  const alert = dialog(page).getByRole('alert');
  await expect(alert).toContainText('There is no reply code in this text.');
  const field = page.getByLabel('The client’s message');
  await field.fill(message.slice(0, -2));
  await expect(alert).toBeHidden();
  await button(page, 'Read it').click();
  await expect(alert).toContainText('incomplete or wrong');
  await expect(field).toHaveValue(message.slice(0, -2));
  await page.keyboard.press('Escape');

  // With another quote open, it is named which one the reply is for.
  await page.goto('/#/quote/other');
  await expect(topBar(page, other.number)).toBeVisible();
  await read(page, message);
  await expect(dialog(page)).toContainText(
    `This reply is not for the quote you have open but for ${sent.number}.`,
  );
  await button(page, 'Back').click();
  await expect(page.getByLabel('The client’s message')).toHaveValue(message);
  await page.keyboard.press('Escape');

  // Once the author has started on the next revision, the reply is about an earlier one.
  await page.goto(`/#/quote/${sent.id}`);
  await button(page, 'Create a new revision to edit').click();
  await expect(topBar(page, `${sent.number}-R2`)).toBeVisible();
  await page.goto('/#/');
  await read(page, message);
  await expect(dialog(page)).toContainText(`there is already a draft ${sent.number}-R`);
  await expect(dialog(page).getByRole('button', { name: /Mark|Create/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Somewhere else the quote is unknown.
  const context = await page.context().browser()?.newContext();
  const elsewhere = await context?.newPage();
  if (!context || !elsewhere) throw new Error('No browser');
  await importQuote(elsewhere, other);
  await read(elsewhere, message);
  await expect(dialog(elsewhere).getByRole('alert')).toContainText('belongs to none of the quotes');
  await context.close();
});
