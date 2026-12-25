import { expect, type Page } from '@playwright/test';
import type { Quote } from '../src/domain/quote';
import { asBackup } from './fixtures';

export async function importQuote(page: Page, quote: Quote) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Import' }).first().click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(asBackup(quote)),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('status')).toContainText('Import finished');
}
