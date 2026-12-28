import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { buildQuote } from '../src/domain/testing/builders';
import { chooseBackup, download, importWorkspace } from './actions';
import { expectAccessible, expectNoSidewaysScroll } from './scan';
import { test } from './test';

const DAY = 86_400_000;
const START = Date.parse('2026-06-01T09:00:00.000Z');
const reminder = (page: Page) => page.getByRole('complementary', { name: 'Backup reminder' });
const samples = (page: Page) => page.getByRole('complementary', { name: /^Sample data is on/ });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function openAfter(page: Page, days: number) {
  await page.clock.setFixedTime(START + days * DAY);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** A quote that was made on the first day. */
async function begin(page: Page) {
  await page.clock.setFixedTime(START);
  await page.goto('/');
  await button(page, 'New quote').click();
  await button(page, 'Create quote').click();
  await expect(page.getByLabel('Quote title')).toBeVisible();
  await page.goto('/#/');
}

const saveBackup = (page: Page) =>
  download(page, async () => {
    // Again by the menu if the browser cancels the download: the reminder is gone by then.
    if (await reminder(page).isVisible()) {
      await reminder(page).getByRole('button', { name: 'Back up' }).click();
    } else await chooseBackup(page, 'Back up');
    await expect(page.getByRole('dialog')).toContainText('internal cost information');
    await page.getByRole('dialog').getByRole('button', { name: 'Download file' }).click();
  });

test('reminds after a week, and again a month after the backup', async ({ page }) => {
  await begin(page);
  await expect(reminder(page)).toBeHidden();
  await openAfter(page, 6);
  await expect(reminder(page)).toBeHidden();
  await openAfter(page, 8);
  await expect(reminder(page)).toContainText('There is no known backup in this browser.');
  await expectAccessible(page, 'reminder');
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoSidewaysScroll(page);
  await expectAccessible(page, 'reminder on a phone');

  const file = await saveBackup(page);
  await expect(reminder(page)).toBeHidden();
  const text = await readFile(await file.path(), 'utf8');
  expect(text).not.toMatch(/reminder|lastBackupAt|dismissedAt/i);
  await openAfter(page, 37);
  await expect(reminder(page)).toBeHidden();
  await openAfter(page, 38);
  await expect(reminder(page)).toContainText('Your last backup is from 9 Jun 2026.');
});

test('can be put off for a week, and gives the focus back to the page', async ({ page }) => {
  await begin(page);
  await openAfter(page, 8);
  await reminder(page).getByRole('button', { name: 'Not now' }).focus();
  await page.keyboard.press('Enter');
  await expect(reminder(page)).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await openAfter(page, 14);
  await expect(reminder(page)).toBeHidden();
  await openAfter(page, 15);
  await expect(reminder(page)).toBeVisible();
});

test('the file of a single quote is no backup of everything', async ({ page }) => {
  await begin(page);
  await openAfter(page, 8);
  await page.getByRole('row').nth(1).getByRole('button').first().click();
  await expect(reminder(page)).toBeVisible();
  await button(page, 'Export as JSON').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Download file' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('status')).toContainText('.json');
  await expect(reminder(page)).toBeVisible();
});

test('never shares the page with the line about samples', async ({ page }) => {
  await page.clock.setFixedTime(START);
  await page.goto('/');
  await button(page, 'Explore with sample data').click();
  await expect(samples(page)).toBeVisible();
  await openAfter(page, 60);
  await expect(samples(page)).toBeVisible();
  await expect(reminder(page)).toBeHidden();

  await button(page, 'New quote').first().click();
  await button(page, 'Create quote').click();
  await expect(page.getByLabel('Quote title')).toBeVisible();
  await page.goto('/#/');
  await openAfter(page, 68);
  await expect(reminder(page)).toBeVisible();
  await expect(samples(page)).toBeHidden();
  await reminder(page).getByRole('button', { name: 'Not now' }).click();
  await expect(reminder(page)).toBeHidden();
  await expect(samples(page)).toBeVisible();
});

test('a workspace that was just restored from a file needs no other', async ({ page }) => {
  await page.clock.setFixedTime(Date.parse('2026-01-10T09:00:00.000Z'));
  await importWorkspace(page, [buildQuote({ createdAt: '2025-10-01T09:00:00.000Z' })]);
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(reminder(page)).toBeHidden();
});
