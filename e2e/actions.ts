import { expect, type Download, type Page } from '@playwright/test';
import { createWorkspaceBackup } from '../src/domain/backup';
import type { Quote } from '../src/domain/quote';
import { EMPTY_WORKSPACE } from '../src/domain/workspace';
import { asBackup } from './fixtures';

/**
 * Tries again when the browser cancels the download. Driven by Playwright on Windows, Chrome and
 * Edge do so once in a while, also on an empty page without the app.
 */
export async function download(page: Page, start: () => Promise<void>): Promise<Download> {
  for (let attempt = 1; ; attempt++) {
    const event = page.waitForEvent('download');
    await start();
    const file = await event;
    const failure = await file.failure();
    if (failure === null) return file;
    if (attempt === 3 || failure !== 'canceled') throw new Error(`Download failed: ${failure}`);
  }
}

/** Chooses from the panel that has everything that leaves a quote. */
export async function chooseOutput(
  page: Page,
  name:
    | 'Save as PDF / Print'
    | 'Download interactive HTML'
    | 'Download calendar file (.ics)'
    | 'Presentation'
    | 'Payment summary'
    | 'Save as template',
) {
  await openOutput(page);
  await page.getByRole('button', { name, exact: true }).click();
}

/** The name is shorter on phones. */
export const openOutput = (page: Page) =>
  page.getByRole('button', { name: /^Export( \/ Share)?$/ }).click();

export async function chooseBackup(page: Page, name: 'Back up' | 'Import') {
  await page.getByRole('button', { name: 'Backups', exact: true }).click();
  await page.getByRole('banner').getByRole('button', { name, exact: true }).click();
}

/** Shows the details of every line, among them the internal costs. */
export const openLines = (page: Page) =>
  page.getByRole('button', { name: 'Open all', exact: true }).click();

export const importQuote = (page: Page, quote: Quote) => importFile(page, asBackup(quote));

export const importWorkspace = (page: Page, quotes: Quote[]) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup({ ...EMPTY_WORKSPACE, quotes }, '2026-01-05T09:00:00.000Z'),
    ),
  );

export async function importFile(page: Page, content: string) {
  await page.goto('/');
  await chooseBackup(page, 'Import');
  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('status')).toContainText('Import finished');
}
