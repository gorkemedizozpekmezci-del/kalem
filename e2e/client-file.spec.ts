import { expect, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { toClientQuote } from '../src/domain/client-quote';
import { computePricing } from '../src/domain/pricing';
import type { Quote } from '../src/domain/quote';
import { createI18n } from '../src/i18n';
import { chooseOutput, download, importQuote } from './actions';
import { compactQuote, longQuote, SECRET_COST, SECRET_PATTERN, shortQuote } from './fixtures';
import { scan } from './scan';
import { paste, test } from './test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const [section] = compactQuote.sections;
const [item] = section?.items ?? [];
if (!section || !item) throw new Error('The test quote has no line');

/** Everything that takes part in the totals, with amounts that need rounding. */
const optionsQuote: Quote = {
  ...compactQuote,
  status: 'sent',
  sentAt: compactQuote.updatedAt,
  discount: { kind: 'amount', amount: 333_33 },
  withholding: { enabled: true, rateBps: 2_000 },
  sections: [
    {
      ...section,
      items: [
        item,
        { ...item, id: 'seo', title: 'SEO', unitPrice: 777_77, inclusion: 'optional' },
        {
          ...item,
          id: 'care',
          title: 'Bakım',
          unitPrice: 99_99,
          taxRateBps: 1_000,
          inclusion: 'optional-selected',
        },
      ],
    },
  ],
};

const select = (quote: Quote, chosen: readonly string[]): Quote => ({
  ...quote,
  sections: quote.sections.map((part) => ({
    ...part,
    items: part.items.map((line) =>
      line.inclusion === 'included'
        ? line
        : { ...line, inclusion: chosen.includes(line.id) ? 'optional-selected' : 'optional' },
    ),
  })),
});

/** Not the folder for test results: browsers cannot open paths over 260 characters on Windows. */
let folder = '';
test.beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'kalem-'));
});
test.afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** Downloads the file through the app and returns where it is on the disk. */
async function exportFile(page: Page, quote: Quote): Promise<string> {
  await importQuote(page, quote);
  await page.goto(`/#/quote/${quote.id}`);
  const file = await download(page, async () => {
    await chooseOutput(page, 'Download interactive HTML');
    await page.getByRole('dialog').getByRole('button', { name: 'Download' }).click();
  });
  expect(file.suggestedFilename()).toMatch(/\.html$/);
  const path = join(folder, 'quote.html');
  await file.saveAs(path);
  await expect(page.getByRole('dialog')).toBeHidden();
  return path;
}

/** Opens the file from the disk without a network and collects everything that goes wrong. */
async function openOffline(page: Page, path: string) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    if (!/^(file|data):/.test(request.url())) problems.push(`request: ${request.url()}`);
  });
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(path).href);
  return problems;
}

test('works from the disk without a network and agrees with the app', async ({ page }) => {
  const path = await exportFile(page, optionsQuote);
  const problems = await openOffline(page, path);
  const { formatMoney } = createI18n('tr');

  const expectTotals = async (chosen: string[]) => {
    const quote = select(optionsQuote, chosen);
    const pricing = computePricing(quote);
    const money = (amount: number) => formatMoney(amount, quote.currency);
    const values = page.locator('[data-totals] dd');
    await expect(values.last()).toHaveText(money(pricing.payable));
    await expect(page.locator('[data-payable]')).toHaveText(money(pricing.payable));
    const shown = await values.allTextContents();
    for (const amount of [
      pricing.netTotal,
      ...pricing.taxes.map((tax) => tax.amount),
      pricing.grandTotal,
      -pricing.withholding,
    ]) {
      expect(shown).toContain(money(amount));
    }
    expect(await page.locator('[data-payment]').allTextContents()).toEqual(
      toClientQuote(quote).paymentStages.map((stage) => money(stage.amount)),
    );
    await expect(page.locator('[data-summary]')).toHaveValue(
      new RegExp(`: ${money(pricing.payable).replace(/[.$]/g, '\\$&')}$`),
    );
  };

  await expect(page.getByText('Bu görünümde seçim yapılamıyor.')).toBeHidden();
  await expectTotals(['care']);
  await page.getByRole('checkbox', { name: /SEO/ }).check();
  await expectTotals(['seo', 'care']);
  await page.getByRole('checkbox', { name: /Bakım/ }).uncheck();
  await expectTotals(['seo']);
  // The whole label is the target, and the keyboard works too.
  await page.getByText('SEO', { exact: true }).click();
  await expectTotals([]);
  await page.getByRole('checkbox', { name: /Bakım/ }).press('Space');
  await expectTotals(['care']);

  const summary = await page.locator('[data-summary]').inputValue();
  expect(summary).toContain(optionsQuote.number);
  expect(summary).toMatch(/Seçilen opsiyonel kalemler:\n- Bakım/);
  expect(summary).toMatch(/Seçilmeyen opsiyonel kalemler:\n- SEO/);
  expect(problems).toEqual([]);
});

test('copies the summary, or selects it when the browser refuses', async ({ page }) => {
  await openOffline(page, await exportFile(page, optionsQuote));
  const summary = page.locator('[data-summary]');
  const status = page.locator('[data-copy-status]');

  await page.getByRole('radio', { name: 'Bu hâliyle kabul ediyorum' }).check();
  // The real thing, checked by pasting it.
  await button(page, 'Yanıtı kopyala').click();
  await expect(status).toContainText('Yanıt kopyalandı.');
  await page.evaluate(() => {
    const field = document.createElement('textarea');
    field.id = 'paste';
    document.body.prepend(field);
  });
  await paste(page.locator('#paste'));
  await expect(page.locator('#paste')).toHaveValue(await summary.inputValue());

  // Some previews inside other programs refuse with an error. This comes first, while the status
  // still says that the summary was copied.
  for (const throws of [true, false]) {
    await page.evaluate((throws) => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      Object.defineProperty(document, 'execCommand', {
        configurable: true,
        value: () => {
          if (throws) throw new Error('Not allowed here');
          return false;
        },
      });
    }, throws);
    await button(page, 'Yanıtı kopyala').click();
    await expect(status).toContainText('Kopyalanamadı');
    expect(
      await summary.evaluate((field: HTMLTextAreaElement) => [
        document.activeElement === field,
        field.selectionStart,
        field.selectionEnd === field.value.length,
      ]),
    ).toEqual([true, 0, true]);
  }
});

test('can be read, but not changed, without JavaScript', async ({ page, browser }) => {
  const path = await exportFile(page, optionsQuote);
  const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
  const reader = await context.newPage();
  await reader.goto(pathToFileURL(path).href);
  const text = await reader.locator('main').innerText();
  const { payable } = computePricing(optionsQuote);
  expect(text).toContain(createI18n('tr').formatMoney(payable, optionsQuote.currency));
  expect(text).toContain(optionsQuote.title);
  await expect(reader.getByText('Bu görünümde seçim yapılamıyor.')).toBeVisible();
  await expect(reader.getByRole('checkbox', { name: /SEO/ })).toBeDisabled();
  await expect(reader.getByRole('button')).toHaveCount(0);
  await expect(reader.getByRole('radio')).toHaveCount(0);
  await expect(reader.locator('[data-bar]')).toBeHidden();
  await context.close();
});

test('hostile texts stay texts, and foreign scripts do not run', async ({ page }) => {
  const attack = `"></textarea></script><script>window.hacked=1</script><img src=x onerror="window.hacked=1">`;
  const path = await exportFile(page, {
    ...optionsQuote,
    title: attack,
    notes: attack,
    client: { ...optionsQuote.client, name: attack },
    sections: optionsQuote.sections.map((part) => ({
      ...part,
      title: attack,
      items: part.items.map((line) => ({ ...line, title: `${line.id} ${attack}` })),
    })),
  });
  const problems = await openOffline(page, path);
  await page.getByRole('checkbox', { name: /^seo/ }).check();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(attack);
  await expect(page.locator('[data-summary]')).toHaveValue(/- seo "><\/textarea>/);
  expect(await page.locator('main img, main script').count()).toBe(0);
  expect(problems).toEqual([]);

  // Even if a script got in, the policy would stop it, and nothing could be sent anywhere.
  const blocked = await page.evaluate(async () => {
    const violations: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      violations.push(event.effectiveDirective);
    });
    const script = document.createElement('script');
    script.textContent = 'window.hacked=1';
    document.body.append(script);
    const button = document.createElement('button');
    button.setAttribute('onclick', 'window.hacked=1');
    document.body.append(button);
    button.click();
    const sent = await fetch('https://example.invalid/').then(
      () => true,
      () => false,
    );
    // The events are delivered a moment later.
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { hacked: 'hacked' in window, sent, violations: violations.sort() };
  });
  expect(blocked).toEqual({
    hacked: false,
    sent: false,
    violations: ['connect-src', 'script-src-attr', 'script-src-elem'],
  });
});

test('contains no cost or margin', async ({ page }) => {
  for (const quote of [optionsQuote, longQuote]) {
    const content = await readFile(await exportFile(page, quote), 'utf8');
    expect(content).toContain(quote.number);
    expect(content).not.toMatch(SECRET_PATTERN);
    expect(content).not.toContain(String(SECRET_COST));
    expect(content).not.toMatch(/unitCost|profit|revenue|maliyet|marj/i);
  }
});

test('says that a draft is a draft, and that the PDF is binding', async ({ page }) => {
  await importQuote(page, compactQuote);
  await page.goto(`/#/quote/${compactQuote.id}`);
  await chooseOutput(page, 'Download interactive HTML');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('This quote is a draft.');
  await expect(dialog).toContainText('Some email services block .html attachments.');
  await expect(dialog).toContainText('Send the PDF as the binding document.');
  await page.keyboard.press('Escape');

  await openOffline(page, await exportFile(page, compactQuote));
  await expect(page.locator('.draft')).toContainText('TASLAK');
  await expect(page).toHaveTitle(/^TASLAK/);
  // Its content may still change, so there is nothing to accept yet.
  await expect(page.getByRole('radio')).toHaveCount(0);
});

for (const [device, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['phone', { width: 360, height: 740 }],
] as const) {
  test(`meets WCAG 2.2 AA and does not scroll sideways: ${device}`, async ({ page }) => {
    const quotes = [optionsQuote, select(longQuote, []), shortQuote];
    for (const quote of quotes) {
      await page.context().setOffline(false);
      await page.setViewportSize({ width: 1280, height: 900 });
      const path = await exportFile(page, quote);
      await page.setViewportSize(viewport);
      await openOffline(page, path);
      const { violations } = await scan(page, ['best-practice']).analyze();
      expect(
        violations.map(({ id, nodes }) => [id, nodes[0]?.target, nodes[0]?.failureSummary]),
      ).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
    }
  });
}

test('prints without controls', async ({ page }) => {
  await openOffline(page, await exportFile(page, optionsQuote));
  await page.evaluate(() => {
    window.print = () => {
      document.title = 'printed';
    };
  });
  await button(page, 'Yazdır').click();
  await expect(page).toHaveTitle('printed');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.locator('[data-bar]')).toBeHidden();
  await expect(page.locator('[data-summary]')).toBeHidden();
  await expect(page.locator('[data-totals]')).toBeVisible();
});
