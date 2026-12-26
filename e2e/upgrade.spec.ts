import { expect, type Page } from '@playwright/test';
import v1 from '../src/domain/testing/v1/indexeddb.json' with { type: 'json' };
import { test } from './test';

/** Fills the database like v1.0.0 did, from a page that does not run the app. */
async function installV1(page: Page, keepOpen: boolean) {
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
    { dump: v1, stay: keepOpen },
  );
}

test('quotes of v1.0.0 open as they were and can be revised', async ({ page }) => {
  await installV1(page, false);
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

test('waits for a tab that still runs v1.0.0, then opens by itself', async ({ page, context }) => {
  const oldTab = await context.newPage();
  await installV1(oldTab, true);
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
