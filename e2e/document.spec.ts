import { expect, type Page } from '@playwright/test';
import { designSchema, type Design, type Quote } from '../src/domain/quote';
import {
  compactQuote,
  extremeMarkers,
  extremeQuote,
  longQuote,
  SECRET_PATTERN,
  shortQuote,
} from './fixtures';
import { importQuote } from './actions';
import { readPdf, readPreview, readTags } from './pdf';
import { test } from './test';

/** The smallest logo there is. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test.use({ viewport: { width: 1440, height: 900 } });

const withDesign = (quote: Quote, design: Design): Quote => ({
  ...quote,
  brand: { ...quote.brand, design },
});

async function openQuote(page: Page, quote: Quote) {
  await importQuote(page, quote);
  await page.goto(`/#/quote/${quote.id}`);
  await expect(page.locator('section .doc-page').first()).toBeVisible();
}

/** Backgrounds stay off, as they are by default in the print dialog. */
const print = async (page: Page) =>
  readPdf(
    await page.pdf({
      path: test.info().outputPath('quote.pdf'),
      preferCSSPageSize: true,
      printBackground: false,
    }),
  );

for (const design of designSchema.options)
  test(
    `the PDF is the preview, character by character: ${design}`,
    { tag: '@pdf' },
    async ({ page }) => {
      await openQuote(page, withDesign(longQuote, design));
      const preview = await readPreview(page);
      const pdf = await print(page);

      expect(preview.length).toBeGreaterThanOrEqual(3);
      expect(pdf.pages.map(({ size }) => size)).toEqual(preview.map(() => [210, 297]));
      expect(pdf.pages.map(({ text }) => text)).toEqual(
        preview.map((chars) => chars.map(({ char }) => char).join('')),
      );

      const draftMark = 'TASLAK'.length;
      pdf.pages.forEach(({ chars }, pageIndex) => {
        const expected = preview[pageIndex] ?? [];
        const misplaced = chars.slice(draftMark).filter((printed, index) => {
          const shown = expected[index + draftMark];
          if (!shown) return true;
          const isOnSameLine = printed.baseline > shown.top && printed.baseline < shown.bottom;
          const isAtSamePlace = printed.runX === null || Math.abs(printed.runX - shown.left) < 1.5;
          return !isOnSameLine || !isAtSamePlace;
        });
        expect(misplaced, `page ${pageIndex + 1}`).toEqual([]);
      });
    },
  );

test('nothing in the document needs a printed background', async ({ page }) => {
  for (const design of designSchema.options) {
    await openQuote(page, { ...withDesign(compactQuote, design), id: design, number: design });
    const filled = await page
      .locator('section .doc-page')
      .first()
      .locator('*')
      .evaluateAll(
        (elements) =>
          elements
            .map((element) => getComputedStyle(element))
            .filter(
              ({ backgroundColor, backgroundImage, boxShadow }) =>
                backgroundColor !== 'rgba(0, 0, 0, 0)' ||
                backgroundImage !== 'none' ||
                boxShadow !== 'none',
            ).length,
      );
    expect(filled, design).toBe(0);
  }
});

test('the design is chosen per quote and shows at once', async ({ page }) => {
  await openQuote(page, longQuote);
  const sheet = page.locator('section .doc-page').first();
  await expect(sheet).toHaveAttribute('data-design', 'classic');
  await page.getByRole('radio', { name: 'Corporate' }).check();
  await expect(sheet).toHaveAttribute('data-design', 'corporate');
  await expect(page.locator('.doc-print .doc-page').first()).toHaveAttribute(
    'data-design',
    'corporate',
  );
});

test(
  'every page of a draft is marked and numbered in the language of the quote',
  { tag: '@pdf' },
  async ({ page }) => {
    await openQuote(page, longQuote);
    const { pages } = await print(page);
    pages.forEach(({ text }, index) => {
      expect(text).toMatch(/^TASLAK/);
      expect(text).toMatch(new RegExp(`TKL-2026-001-R2Sayfa${index + 1}/${pages.length}$`));
    });
    const all = pages.map(({ text }) => text).join('');
    expect(all).toContain('10saat');
    expect(all).toContain('Teslimattakvimi');
    expect(all).not.toMatch(/Delivery|Page|Subtotal/);
  },
);

test(
  'internal costs appear neither in the preview nor in the PDF',
  { tag: '@pdf' },
  async ({ page }) => {
    await openQuote(page, longQuote);
    await expect(page.locator('body')).toContainText('Kurumsal');
    expect(await page.locator('.doc-print, .doc-measure').allInnerTexts()).not.toEqual([]);
    for (const text of await page
      .locator('.doc-print, .doc-measure, section .doc-page')
      .evaluateAll((elements) => elements.map((element) => element.outerHTML))) {
      expect(text).not.toMatch(SECRET_PATTERN);
    }
    for (const { text } of (await print(page)).pages) expect(text).not.toMatch(SECRET_PATTERN);
  },
);

test('a sent quote has no draft mark and no empty sections', { tag: '@pdf' }, async ({ page }) => {
  await openQuote(page, shortQuote);
  const { pages } = await print(page);
  expect(pages).toHaveLength(1);
  const text = pages[0]?.text ?? '';
  expect(text).not.toContain('DRAFT');
  expect(text).toContain('1.5days');
  expect(text).toContain('€150.00');
  expect(text).toMatch(/TKL-2026-002Page1\/1$/);
  expect(text).not.toMatch(
    /Discount|Subtotal|Withholding|Optional|Delivery|Payment|Notes|Terms|Signature|undefined|null/,
  );
});

test(
  'printing suggests a file name and then restores the page title',
  { tag: '@pdf' },
  async ({ page }) => {
    await openQuote(page, longQuote);
    const name = 'TKL-2026-001-R2 - Kurumsal web sitesi ve müşteri portalı';
    expect((await print(page)).title).toBe(name);
    await expect(page).toHaveTitle('TKL-2026-001-R2 · Kalem');
  },
);

for (const design of designSchema.options)
  test(
    `an extreme quote loses nothing and stays inside the pages: ${design}`,
    { tag: '@pdf' },
    async ({ page }) => {
      await openQuote(page, withDesign(extremeQuote, design));
      const preview = await readPreview(page);
      const { pages } = await print(page);
      expect(pages.map(({ text }) => text)).toEqual(
        preview.map((chars) => chars.map(({ char }) => char).join('')),
      );
      const all = pages.map(({ text }) => text).join('');
      for (const marker of extremeMarkers) expect(all).toContain(marker);

      // The body ends at 275 mm, above the footer; the text before it is all that counts here.
      const footerLength = (index: number) => `TKL-2026-001Page${index + 1}/${pages.length}`.length;
      preview.forEach((chars, index) => {
        const body = chars.slice('DRAFT'.length, -footerLength(index));
        expect(Math.max(...body.map(({ bottom }) => bottom))).toBeLessThanOrEqual(
          (275 * 96) / 25.4 + 1,
        );
        expect(Math.max(...body.map(({ left }) => left))).toBeLessThanOrEqual((192 * 96) / 25.4);
      });
    },
  );

test('the preview follows the form', { tag: '@pdf' }, async ({ page }) => {
  await openQuote(page, { ...longQuote, id: 'draft' });
  await page.getByLabel('Quote title').fill('Yeni başlık');
  await expect(page.locator('section .doc-title')).toHaveText('Yeni başlık');
  expect((await print(page)).pages[0]?.text).toContain('Yenibaşlık');
});

test(
  'a PDF with tags has headings, tables and a language for screen readers',
  { tag: '@pdf' },
  async ({ page }) => {
    // A quote in Turkish, printed from the app in English.
    const quote: Quote = {
      ...longQuote,
      brand: { ...longQuote.brand, logoDataUrl: PIXEL },
      status: 'sent',
      sentAt: longQuote.updatedAt,
    };
    await openQuote(page, quote);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const { title, language, pages } = await readTags(
      await page.pdf({ preferCSSPageSize: true, tagged: true }),
    );
    expect(language).toBe('tr');
    expect(title).toContain(quote.title);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    const tags = pages.flat();
    const withRole = (role: string) => tags.filter((tag) => tag.role === role);
    expect(withRole('H1').map(({ text }) => text)).toEqual([quote.title]);
    expect(withRole('H2').map(({ text }) => text)).toEqual([
      ...['Kapsam ve fiyatlar', 'Opsiyonel kalemler', 'Teslimat takvimi', 'Ödeme planı'],
      ...['Notlar', 'Şartlar ve koşullar', 'Onay ve imza'],
    ]);
    expect(withRole('H3').map(({ text }) => text)).toEqual(
      quote.sections.map((section) => section.title),
    );
    expect(tags.filter(({ alt }) => alt !== undefined).map(({ role, alt }) => [role, alt])).toEqual(
      [['Figure', quote.sender.company]],
    );

    // Every table begins with its columns, again on each page it reaches.
    const tables = withRole('Table').map((table) =>
      table.children.filter(({ role }) => role === 'TR').map((row) => row.children),
    );
    expect(tables.length).toBeGreaterThan(3);
    for (const [head = [], ...rows] of tables) {
      expect(head.map(({ role }) => role)).toEqual(head.map(() => 'TH'));
      const columns = head.map(({ text }) => text).join('|');
      expect([
        'Kalem|Miktar|Birim fiyat|KDV|Tutar (KDV hariç)',
        'Ödeme|Ne zaman|Oran|Tutar',
      ]).toContain(columns);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.every(({ role }) => role === 'TD')).toBe(true);
        // A line, a subtotal, or a title or description over all columns.
        expect([head.length, 2, 1]).toContain(row.length);
      }
    }
    // Nothing a client can see is missing from what is read out. Where a line breaks, its space is lost.
    const dense = (text: string) => text.replace(/\s/g, '');
    const cells = tables.flat(2).map(({ text }) => dense(text));
    for (const section of quote.sections)
      for (const { title: line } of section.items)
        expect(cells.some((text) => text.startsWith(dense(line)))).toBe(true);
  },
);
