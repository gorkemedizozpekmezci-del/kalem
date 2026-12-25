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

export const importQuote = (page: Page, quote: Quote) => importFile(page, asBackup(quote));

export const importWorkspace = (page: Page, quotes: Quote[]) =>
  importFile(
    page,
    JSON.stringify(
      createWorkspaceBackup({ ...EMPTY_WORKSPACE, quotes }, '2026-01-05T09:00:00.000Z'),
    ),
  );

async function importFile(page: Page, content: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Import' }).first().click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('status')).toContainText('Import finished');
}
