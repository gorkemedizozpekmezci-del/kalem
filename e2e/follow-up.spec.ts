import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Quote } from '../src/domain/quote';
import { chooseOutput, download, importWorkspace } from './actions';
import { compactQuote, SECRET_PATTERN } from './fixtures';
import { paste, test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const row = (page: Page, title: string) =>
  page.getByRole('row').filter({ has: page.getByRole('button', { name: title, exact: true }) });

const sent: Quote = {
  ...compactQuote,
  id: 'waiting',
  number: 'TKL-2026-101',
  revision: 1,
  title: 'Portal',
  status: 'sent',
  sentAt: '2026-03-05T12:00:00.000Z',
  issueDate: '2026-03-05',
  validUntil: '2026-04-30',
  client: { ...compactQuote.client, name: 'Mert', email: 'mert@cinar.example' },
};
const quotes: Quote[] = [
  sent,
  {
    ...{ ...sent, id: 'fresh', number: 'TKL-2026-102', title: 'Fresh' },
    sentAt: '2026-03-09T12:00:00.000Z',
  },
  {
    ...{ ...sent, id: 'ending', number: 'TKL-2026-103', title: 'Ending' },
    ...{ sentAt: '2026-03-09T12:00:00.000Z', validUntil: '2026-03-11' },
  },
  {
    ...{ ...sent, id: 'agreed', number: 'TKL-2026-104', title: 'Agreed' },
    ...{ status: 'approved', decidedAt: '2026-03-08T12:00:00.000Z' },
  },
];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime('2026-03-10T10:00:00');
  await importWorkspace(page, quotes);
});

test('list and overview say what is waiting, and nothing else', async ({ page }) => {
  await expect(row(page, 'Portal')).toContainText('5 days without a reply');
  await expect(row(page, 'Ending')).toContainText('Expires tomorrow');
  for (const title of ['Fresh', 'Agreed']) {
    await expect(row(page, title)).not.toContainText(/reply|Follow up/);
  }
  // The link in the row does not select the row.
  await button(page, 'Follow up: Portal').click();
  await expect(dialog(page)).toContainText('Follow-up message: TKL-2026-101');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Follow up: Portal')).toBeFocused();
  await expect(button(page, 'Portal')).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('link', { name: 'Overview' }).click();
  const card = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Time to follow up' }) });
  await expect(card.getByRole('listitem')).toHaveText([/Ending.*tomorrow/, /Portal.*5 days/]);
  await button(page, 'Follow up: Ending').click();
  await expect(dialog(page)).toContainText('TKL-2026-103');
});

test('a message is chosen, changed, copied and handed to the email program', async ({ page }) => {
  await button(page, 'Portal').click();
  await button(page, 'Follow up').click();
  const message = page.getByLabel('Message', { exact: true });
  const mail = dialog(page).getByRole('link', { name: 'Open in email app' });
  // In the language of the quote, whatever the language of the app is.
  await expect(message).toHaveValue(/^Merhaba Mert,[\s\S]*“Portal” \(TKL-2026-101\)/);
  await expect(button(page, 'Gentle')).toHaveAttribute('aria-pressed', 'true');
  const gentle = await message.inputValue();

  await button(page, 'Last reminder').click();
  await expect(message).not.toHaveValue(gentle);
  await message.fill('Kendi metnim');
  await button(page, 'Gentle').click();
  await expect(message).toHaveValue(gentle);
  await button(page, 'Last reminder').click();
  await expect(message).toHaveValue('Kendi metnim');
  await expect(mail).toHaveAttribute('href', /^mailto:mert@cinar\.example\?.*body=Kendi%20metnim$/);

  await button(page, 'Copy message').click();
  await expect(dialog(page).getByRole('status')).toHaveText('Message copied.');
  await paste(message);
  await expect(message).toHaveValue('Kendi metnim');

  await message.fill('x'.repeat(3_000));
  await expect(mail).toHaveCount(0);
  await expect(dialog(page)).toContainText('too long for an email link');
  // Nothing in the app leads to another site.
  await expect(page.locator('a[href^="http"]')).toHaveCount(0);

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });
  await button(page, 'Copy message').click();
  await expect(dialog(page).getByRole('status')).toContainText('The text is selected');
  await expect(message).toBeFocused();
});

/** Unfolded lines of the downloaded file. `open` leads to the dialog, again if need be. */
async function calendar(page: Page, open: () => Promise<void>) {
  const file = await download(page, async () => {
    await open();
    await dialog(page).getByRole('button', { name: 'Download' }).click();
  });
  // WebKit on Linux replaces the spaces.
  expect(file.suggestedFilename()).toMatch(/^TKL-2026-10\d[ _]-[ _].*\.ics$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).not.toMatch(SECRET_PATTERN);
  return content.replaceAll('\r\n ', '').split('\r\n');
}
const startOf = (lines: string[]) => lines.filter((line) => line.startsWith('DTSTART'));

test('the days of a sent quote go into the calendar', async ({ page }) => {
  const open = async () => {
    await button(page, 'Follow up: Portal').click();
    await button(page, 'Add a reminder to your calendar').click();
  };
  await open();
  await expect(dialog(page)).toContainText('Add to calendar: TKL-2026-101');
  await expect(page.getByLabel('Follow-up date')).toHaveValue('2026-03-11');
  await expect(page.getByLabel('Payment days')).not.toBeChecked();
  await expect(dialog(page)).toContainText('the quote is not approved yet');
  // Leaving the second dialog leads back to where the first one was opened.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(button(page, 'Follow up: Portal')).toBeFocused();
  const lines = await calendar(page, async () => {
    await open();
    await page.getByLabel('Follow-up date').fill('2026-03-16');
  });
  expect(startOf(lines)).toEqual(['DTSTART;VALUE=DATE:20260316', 'DTSTART;VALUE=DATE:20260430']);
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('status')).toContainText('Calendar file downloaded');
});

test('payments of an approved quote go into the calendar, amounts only on request', async ({
  page,
}) => {
  const open = async () => {
    await page.goto('/#/quote/agreed');
    await chooseOutput(page, 'Download calendar file (.ics)');
    await expect(page.getByLabel('Follow-up day')).toHaveCount(0);
    await expect(page.getByLabel('Payment days')).toBeChecked();
    await expect(page.getByLabel('Include payment amounts')).not.toBeChecked();
  };
  const plain = await calendar(page, open);
  expect(startOf(plain)).toContain('DTSTART;VALUE=DATE:20260308');
  expect(plain.join('\n')).not.toMatch(/₺|TRY/);

  const detailed = await calendar(page, async () => {
    await open();
    await page.getByLabel('Include payment amounts').check();
  });
  expect(detailed.join('\n')).toMatch(/DESCRIPTION:.*(₺|TRY)/);
  const uids = (lines: string[]) => lines.filter((line) => line.startsWith('UID:'));
  expect(uids(detailed)).toEqual(uids(plain));

  await open();
  await page.getByLabel('Payment days').uncheck();
  await expect(dialog(page).getByRole('button', { name: 'Download' })).toBeDisabled();
});

test('a quote that is still a draft has nothing to follow up', async ({ page }) => {
  await page.goto('/#/quote/fresh');
  await button(page, 'Create a new revision to edit').click();
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Export / Share' }).click();
  await expect(button(page, 'Save as template')).toBeVisible();
  await expect(button(page, 'Download calendar file (.ics)')).toHaveCount(0);
  await page.goto('/#/');
  await expect(button(page, 'Follow up')).toHaveCount(0);
});
