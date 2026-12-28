import { expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import v1 from '../src/domain/testing/v1/indexeddb.json' with { type: 'json' };
import v3 from '../src/domain/testing/v3/indexeddb.json' with { type: 'json' };
import v4 from '../src/domain/testing/v4/indexeddb.json' with { type: 'json' };
import written from '../src/domain/testing/v4/document.json' with { type: 'json' };
import printed from '../src/domain/testing/v4/pdf.json' with { type: 'json' };
import { readPdf } from './pdf';
import { test } from './test';

/** Fills the database like an earlier version did, from a page that does not run the app. */
async function install(page: Page, dump: typeof v1 | typeof v3 | typeof v4, keepOpen = false) {
  await page.goto('/favicon.svg');
  await page.evaluate(
    async ({ dump, stay }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('kalem', dump.version);
        request.onupgradeneeded = () => {
          for (const store of Object.keys(dump.stores)) request.result.createObjectStore(store);
        };
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(new Error('Cannot create the database'));
        };
      });
      const tx = db.transaction(Object.keys(dump.stores), 'readwrite');
      for (const [store, records] of Object.entries(dump.stores)) {
        for (const [key, value] of records) tx.objectStore(store).put(value, key as string);
      }
      await new Promise((resolve) => {
        tx.oncomplete = resolve;
      });
      if (!stay) db.close();
    },
    { dump, stay: keepOpen },
  );
}

test('quotes of v1.0.0 open as they were and can be revised', async ({ page }) => {
  await install(page, v1);
  await page.goto('/');
  await expect(page.getByRole('row')).toHaveCount(6);
  for (const [title, amount] of [
    ['Online shop relaunch', '€11,856.00'],
    ['Mobil sipariş uygulaması tasarımı', '305,760.00'],
    ['Patient portal roadmap', '£8,208.00'],
    ['Kitap kataloğu ve sipariş sitesi', '230,400.00'],
    ['Member app redesign', '17,472.00'],
  ] as const) {
    await expect(page.getByRole('row', { name: new RegExp(title) })).toContainText(amount);
  }
  await expect(page.getByText(/could not be read/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Online shop relaunch' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Quote title').fill('Edited in v2');
  await page.reload();
  await expect(page.getByLabel('Quote title')).toHaveValue('Edited in v2');
  await expect(page.locator('section .doc-page').first()).toContainText('Edited in v2');
});

test('data and a client file of v3.0.1 keep working', async ({ page }) => {
  await install(page, v3);
  // The client answers with the file that v3.0.1 had made.
  const file = await page.context().newPage();
  await file.goto(pathToFileURL(resolve('src/domain/testing/v3/client.html')).href);
  await file.getByRole('radio', { name: 'Bu hâliyle kabul ediyorum' }).check();
  const message = await file.locator('[data-summary]').inputValue();
  await file.close();
  expect(message).toContain('KLM-');

  await page.goto('/');
  await expect(page.getByRole('row')).toHaveCount(5);
  await expect(page.getByText(/could not be read/)).toHaveCount(0);
  await expect(page.getByRole('row', { name: /TKL-2026-003/ })).toContainText('8,169.73');
  await page.getByRole('button', { name: 'Read reply' }).click();
  await page.getByLabel('The client’s message').fill(message);
  await page.getByRole('button', { name: 'Read it' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('The client accepts the quote as you sent it.');
  await dialog.getByRole('button', { name: 'Mark as approved' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole('row', { name: /TKL-2026-003/ })).toContainText('Approved');
});

test('data and a client file of v4.0.1 keep working', async ({ page }) => {
  await install(page, v4);
  const file = await page.context().newPage();
  await file.goto(pathToFileURL(resolve('src/domain/testing/v4/client.html')).href);
  await file.getByRole('radio', { name: /^Temel/ }).check();
  await file.getByRole('radio', { name: 'Bu hâliyle kabul ediyorum' }).check();
  const message = await file.locator('[data-summary]').inputValue();
  await file.close();

  await page.goto('/');
  await expect(page.getByRole('row')).toHaveCount(7);
  await expect(page.getByText(/could not be read/)).toHaveCount(0);
  // Payments and the time that was noted.
  await page.goto('/#/payments/TKL-2026-004');
  await expect(page.getByLabel(/^Paid on: /)).toHaveValue('2026-02-03');
  await page.goto('/#/job/TKL-2026-004');
  await expect(page.getByLabel(/^Time spent/).first()).toHaveValue('3');
  await expect(page.getByLabel('Job completed')).toBeChecked();

  await page.goto('/#/');
  await page.getByRole('button', { name: 'Read reply' }).click();
  await page.getByLabel('The client’s message').fill(message);
  await page.getByRole('button', { name: 'Read it' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('The client accepts the Temel package.');
  await dialog.getByRole('button', { name: 'Mark as approved' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole('row', { name: /TKL-2026-005/ })).toContainText('Approved');
});

test('documents say what they did in v4.0.1', async ({ page }) => {
  await install(page, v4);
  for (const [id, text] of Object.entries(written)) {
    await page.goto(`/#/quote/${id}`);
    await page.reload();
    // The copy that is measured has not been divided into pages, which depends on the fonts.
    const document = page.locator('.doc-measure').first();
    await expect(document).toBeAttached();
    expect(
      (await document.evaluate((element) => element.textContent)).replace(/\s+/g, ''),
      id,
    ).toBe(text);
  }
});

test('documents print as they did in v4.0.1 @pdf', async ({ page }) => {
  // Documents use a font of the system. With another one, v4.0.1 breaks the pages elsewhere, too.
  test.skip(process.platform !== 'win32', 'The pages were recorded on Windows');
  await install(page, v4);
  for (const [id, pages] of Object.entries(printed)) {
    await page.goto(`/#/quote/${id}`);
    await page.reload();
    await expect(page.locator('section .doc-page')).toHaveCount(pages.length);
    await page.evaluate(() => document.fonts.ready);
    const pdf = await readPdf(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
    expect(
      pdf.pages.map(({ text }) => text),
      id,
    ).toEqual(pages);
  }
});

test('waits for a tab that still runs v1.0.0, then opens by itself', async ({ page, context }) => {
  const oldTab = await context.newPage();
  await install(oldTab, v1, true);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Kalem is open in another tab' })).toBeVisible();
  await oldTab.close();
  // The browser itself may take seconds to let go of the database of a closed tab.
  await expect(page.getByRole('row')).toHaveCount(6, { timeout: 30_000 });
});

test('a tab that became outdated says so and has saved what was typed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New quote', exact: true }).click();
  await page.getByRole('button', { name: 'Create quote' }).click();
  await page.getByLabel('Quote title').fill('Typed at the last moment');
  const titles = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const request = indexedDB.open('kalem', 99);
        request.onsuccess = () => {
          const all = request.result.transaction('quotes').objectStore('quotes').getAll();
          all.onsuccess = () => {
            resolve((all.result as { title: string }[]).map(({ title }) => title));
          };
        };
      }),
  );
  expect(titles).toEqual(['Typed at the last moment']);
  await expect(page.getByText('Kalem was updated in another tab.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
});
