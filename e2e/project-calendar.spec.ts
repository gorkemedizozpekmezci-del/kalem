import { expect, type Page } from '@playwright/test';
import type { Quote } from '../src/domain/quote';
import { buildMilestone } from '../src/domain/testing/builders';
import { importWorkspace } from './actions';
import { compactQuote } from './fixtures';
import { test } from './test';

const card = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: 'Project calendar' }) });

const project = (number: string, status: Quote['status'], start: string | null): Quote => ({
  ...compactQuote,
  ...{ id: number, number, revision: 1, title: `Project ${number}`, status },
  validUntil: '2098-12-31',
  paymentStages: [],
  sentAt: '2026-01-06T09:00:00.000Z',
  schedule: {
    startDate: start,
    skipWeekends: false,
    milestones: [buildMilestone({ startOffsetDays: 0, durationDays: 14 })],
  },
});

test('a pending quote shows the weeks it shares with approved projects', async ({ page }) => {
  await importWorkspace(page, [
    project('A', 'approved', '2098-03-10'),
    project('B', 'sent', '2098-03-03'),
    project('C', 'sent', '2098-05-05'),
    project('D', 'rejected', '2098-03-03'),
    project('E', 'approved', null),
  ]);
  await page.goto('/#/overview');
  await expect(card(page)).not.toContainText('Project D');
  await expect(card(page).getByRole('link', { name: 'Project A' })).toBeVisible();
  await expect(card(page)).toContainText('Without a start date or milestones');
  await expect(card(page).getByRole('link', { name: 'Project E' })).toBeVisible();

  const pending = card(page).getByRole('button', { name: 'Project B' });
  await expect(pending).toHaveAttribute('aria-pressed', 'false');
  await pending.press('Enter');
  await expect(pending).toHaveAttribute('aria-pressed', 'true');
  await expect(card(page).getByRole('status')).toContainText('these weeks overlap:');
  await expect(card(page).getByRole('status').getByRole('listitem')).toHaveText(
    /^Project A: .*10 Mar.* – .*16 Mar.* \(weeks: 1\)$/,
  );
  await expect(card(page).getByText('Overlapping weeks')).toBeVisible();

  await card(page).getByRole('button', { name: 'Project C' }).click();
  await expect(card(page).getByRole('status')).toContainText('no dates overlap');
  await card(page).getByRole('button', { name: 'Project C' }).click();
  await expect(card(page).getByRole('status')).toBeEmpty();
});
