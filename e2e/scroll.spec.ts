import { expect, type Page } from '@playwright/test';
import type { Quote } from '../src/domain/quote';
import { importWorkspace, openOutput } from './actions';
import { inPackages, longQuote } from './fixtures';
import { test } from './test';

// Browsers without a window hide their scrollbars, and with them everything that covers one.
test.use({
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
  viewport: { width: 1280, height: 720 },
});

const quote: Quote = { ...inPackages(longQuote), id: 'long', status: 'draft', sentAt: null };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const show = (page: Page) => page.getByRole('dialog').getByRole('region');
const pageTop = (page: Page) => page.evaluate(() => window.scrollY);
const top = (page: Page) => show(page).evaluate((region) => region.scrollTop);
const left = (page: Page) =>
  show(page).evaluate((r) => r.scrollHeight - r.clientHeight - r.scrollTop);
const isFullscreen = (page: Page) => page.evaluate(() => document.fullscreenElement !== null);

test.beforeEach(async ({ page }) => {
  await importWorkspace(page, [quote]);
  await page.goto('/#/quote/long');
});

async function present(page: Page) {
  await openOutput(page);
  await button(page, 'Presentation').click();
  await expect(show(page)).toBeVisible();
  await expect.poll(() => isFullscreen(page)).toBe(true);
}

async function leaveFullscreen(page: Page) {
  await button(page, 'Exit full screen').click();
  await expect.poll(() => isFullscreen(page)).toBe(false);
  await expect(button(page, 'Full screen')).toBeVisible();
}

for (const mode of ['full screen', 'window'] as const) {
  test(`the wheel and the scrollbar move the presentation and not the page: ${mode}`, async ({
    page,
  }) => {
    await present(page);
    if (mode === 'window') await leaveFullscreen(page);
    const before = await pageTop(page);

    // Over the text, past the end and straight back.
    await page.mouse.move(600, 300);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => top(page)).toBeGreaterThan(200);
    await expect(async () => {
      await page.mouse.wheel(0, 3000);
      expect(await left(page)).toBeLessThan(2);
    }).toPass();
    await page.mouse.wheel(0, 3000);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => left(page)).toBeGreaterThan(200);

    // Over the bar at the bottom.
    const bar = await page.getByRole('dialog').getByRole('status').boundingBox();
    if (!bar) throw new Error('No total');
    const rest = await left(page);
    await page.mouse.move(bar.x + 20, bar.y + bar.height / 2);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => left(page)).toBeGreaterThan(rest + 200);

    // What can be grabbed at the edge of the window is the scrollbar of the presentation.
    await show(page).evaluate((region) => {
      region.scrollTop = 0;
    });
    const { right, width } = await show(page).evaluate((region) => ({
      right: region.getBoundingClientRect().right,
      width: region.getBoundingClientRect().width - region.clientWidth,
    }));
    const { inner, client } = await page.evaluate(() => ({
      inner: window.innerWidth,
      client: document.documentElement.clientWidth,
    }));
    expect([right, client]).toEqual([inner, inner]);
    // Nothing to grab where scrollbars lie on top of the page.
    if (width > 0) {
      await page.mouse.move(inner - width / 2, 60);
      await page.mouse.down();
      await page.mouse.move(inner - width / 2, 260, { steps: 8 });
      await expect.poll(() => top(page)).toBeGreaterThan(200);
      await page.mouse.up();
    }
    expect(await pageTop(page)).toBe(before);
  });
}

test('another package or option leaves the presentation where it is', async ({ page }) => {
  await present(page);
  await leaveFullscreen(page);
  for (const choice of [
    show(page).getByRole('radio').last(),
    show(page).getByRole('checkbox').first(),
    show(page).getByRole('radio').first(),
  ]) {
    await choice.scrollIntoViewIfNeeded();
    const before = await choice.boundingBox();
    await choice.click();
    await expect(choice).toBeChecked();
    expect((await choice.boundingBox())?.y).toBeCloseTo(before?.y ?? NaN, 0);
  }
  await page.mouse.move(600, 300);
  const before = await top(page);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => top(page)).toBeGreaterThan(before);
});

test('with the keyboard, options come clear of the bar and its buttons scroll nothing', async ({
  page,
}) => {
  await present(page);
  await leaveFullscreen(page);
  await show(page).getByRole('radio').last().check();
  const option = show(page).getByRole('checkbox').first();
  const bar = page.getByRole('dialog').getByRole('status');
  const barTop = (await bar.boundingBox())?.y ?? NaN;
  // The first option lies behind the bar when it gets the focus.
  await option.evaluate((input, y) => {
    input.closest('[role=region]')?.scrollBy(0, input.getBoundingClientRect().top - y);
  }, barTop);
  await show(page).getByRole('radio').last().press('Tab');
  await expect(option).toBeFocused();
  await expect(async () => {
    const box = await option.boundingBox();
    expect((box?.y ?? NaN) + (box?.height ?? NaN)).toBeLessThan(barTop);
  }).toPass();

  await button(page, 'Close presentation').focus();
  const before = await top(page);
  for (const name of ['Full screen', 'Apply choice', 'Reset choice']) {
    await page.keyboard.press('Shift+Tab');
    await expect(button(page, name)).toBeFocused();
  }
  await page.waitForTimeout(300);
  expect(await top(page)).toBe(before);
});

test('the page behind a dialog neither scrolls nor moves', async ({ page }) => {
  await page.evaluate(() => {
    window.scrollTo(0, 200);
  });
  await expect.poll(() => pageTop(page)).toBe(200);
  const place = async () => (await page.getByRole('main').boundingBox())?.x;
  const before = await place();

  // With the mouse itself, because `click` scrolls the page first.
  const opener = await button(page, 'Mark as sent').boundingBox();
  if (!opener) throw new Error('No button');
  await page.mouse.click(opener.x + opener.width / 2, opener.y + opener.height / 2);
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await place()).toBe(before);
  await page.mouse.move(20, 400);
  await page.mouse.wheel(0, 400);
  // Long enough for a smooth scroll to begin.
  await page.waitForTimeout(300);
  expect(await pageTop(page)).toBe(200);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect([await place(), await pageTop(page)]).toEqual([before, 200]);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => pageTop(page)).toBeGreaterThan(200);
});
