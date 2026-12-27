import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toClientQuote } from '../domain/client-quote';
import { sum } from '../domain/money';
import { computePaymentPlan } from '../domain/payment-plan';
import { computePricing } from '../domain/pricing';
import type { Quote } from '../domain/quote';
import { applyChoice } from '../domain/editing';
import {
  balancedSharesArbitrary,
  packagedQuoteArbitrary,
  quoteArbitrary,
} from '../domain/testing/arbitraries';
import { buildItem, buildQuote, buildSection } from '../domain/testing/builders';
import { createI18n } from '../i18n';
import { calculate, initialChoice, summaryText, totalRows } from './choice';
import { toFileData } from './file';
import { isOfferedIn, offeredLines } from './offer';

const dataOf = (quote: Quote) => toFileData(toClientQuote(quote), createI18n(quote.language));

/** The same quote after its author has selected exactly these optional lines. */
function withSelection(quote: Quote, chosen: ReadonlySet<number>): Quote {
  let position = 0;
  return {
    ...quote,
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => {
        const isChosen = chosen.has(position++);
        if (item.inclusion === 'included') return item;
        return { ...item, inclusion: isChosen ? 'optional-selected' : 'optional' };
      }),
    })),
  };
}

/** As many as the random quotes can have lines. */
const picksArbitrary = fc.array(fc.boolean(), { minLength: 24, maxLength: 24 });
/** Finished plans, and ones the author has not finished yet. */
const sharesArbitrary = fc.oneof(
  balancedSharesArbitrary,
  fc.array(fc.integer({ min: 0, max: 5_000 }), { maxLength: 4 }),
);
const stagesOf = (shares: number[]): Quote['paymentStages'] =>
  shares.map((shareBps, index) => ({
    id: `stage-${index}`,
    label: '',
    shareBps,
    due: { kind: 'acceptance' },
  }));

describe('the choice of a client', () => {
  it('gives exactly the amounts of the app, for any quote and any choice', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, sharesArbitrary, picksArbitrary, (blank, shares, picks) => {
        const quote = { ...blank, paymentStages: stagesOf(shares) };
        const data = dataOf(quote);
        const chosen = new Set(
          data.lines.flatMap((line, index) => (line.option && picks[index] ? [index] : [])),
        );
        const outcome = calculate(data, chosen);
        const pricing = computePricing(withSelection(quote, chosen));
        const { stages } = computePaymentPlan(quote.paymentStages, pricing.payable);

        expect(outcome).toMatchObject({
          subtotal: pricing.subtotal,
          quoteDiscount: pricing.quoteDiscount,
          netTotal: pricing.netTotal,
          taxes: pricing.taxes,
          grandTotal: pricing.grandTotal,
          withholding: pricing.withholding,
          payable: pricing.payable,
          payments: stages.map(({ amount }) => amount),
        });
        expect(outcome.scopeNet + outcome.optionsNet).toBe(pricing.subtotal);
      }),
      { numRuns: 500 },
    );
  });

  it('starts with what the author selected, like the PDF', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, (quote) => {
        const client = toClientQuote(quote);
        const data = dataOf(quote);
        const outcome = calculate(data, initialChoice(data));
        expect(outcome.payable).toBe(client.totals.payable);
        expect(outcome.taxes).toEqual(client.totals.taxes);
        expect(outcome.payments).toEqual(client.paymentStages.map(({ amount }) => amount));
      }),
    );
  });

  const quote = buildQuote({
    language: 'en',
    currency: 'EUR',
    number: 'TKL-2026-009',
    title: 'Shop\nrelaunch',
    sections: [
      buildSection([
        buildItem({ title: 'Design', unitPrice: 100_00, taxRateBps: 2_000 }),
        buildItem({ title: 'SEO', unitPrice: 50_00, taxRateBps: 1_000, inclusion: 'optional' }),
        buildItem({ title: '', unitPrice: 20_00, inclusion: 'optional-selected' }),
      ]),
    ],
    discount: { kind: 'percent', rateBps: 1_000 },
    withholding: { enabled: true, rateBps: 2_000 },
  });

  it('shows rows that add up to the amount payable', () => {
    const data = dataOf(quote);
    const outcome = calculate(data, new Set([1]));
    expect(totalRows(data, outcome)).toEqual([
      { label: 'Scope', value: '€100.00' },
      { label: 'Optional items chosen', value: '€50.00' },
      { label: '10% discount', value: '-€15.00' },
      { label: 'Net total', value: '€135.00' },
      { label: 'VAT 10%', value: '€4.50' },
      { label: 'VAT 20%', value: '€18.00' },
      { label: 'Total', value: '€157.50' },
      { label: 'Withholding tax 20%', value: '-€27.00' },
      { label: 'Amount payable', value: '€130.50' },
    ]);
    expect(sum([10_000, 5_000, -1_500, 450, 1_800, -2_700])).toBe(outcome.payable);
  });

  it('names a fixed discount and leaves out what does not apply', () => {
    const data = dataOf({
      ...quote,
      sections: [buildSection([buildItem({ unitPrice: 100_00 })])],
      discount: { kind: 'amount', amount: 5_00 },
      withholding: { enabled: false, rateBps: 2_000 },
    });
    expect(totalRows(data, calculate(data, new Set())).map(({ label }) => label)).toEqual([
      'Discount',
      'Net total',
      'VAT 0%',
      'Total',
    ]);
  });

  it('is summed up in plain text to send back', () => {
    const data = dataOf(quote);
    expect(
      summaryText(data, new Set([1]))
        .split('\n')
        .slice(0, 10),
    ).toEqual([
      'Quote: Shop relaunch',
      'Quote no.: TKL-2026-009',
      'Status: DRAFT',
      '',
      'Optional items chosen:',
      '- SEO (€50.00)',
      '',
      'Optional items not chosen:',
      '- Untitled item (€20.00)',
      '',
    ]);
    const all = summaryText(dataOf({ ...quote, status: 'sent' }), new Set([1, 2]));
    expect(all).toContain('Optional items not chosen:\n- None');
    expect(all).not.toContain('DRAFT');
  });
});

describe('the choice of a package', () => {
  it('gives exactly the amounts of the app, for any package and any options', async () => {
    await fc.assert(
      fc.property(
        packagedQuoteArbitrary,
        sharesArbitrary,
        picksArbitrary,
        (blank, shares, picks) => {
          const quote = { ...blank, paymentStages: stagesOf(shares) };
          const client = toClientQuote(quote);
          const data = toFileData(client, createI18n(quote.language));
          const lines = offeredLines(client);
          const options = lines.filter(({ isOptional, index }) => isOptional && picks[index]);
          const chosen = new Set(options.map(({ index }) => index));
          client.packages?.tiers.forEach(({ id: packageId }, tier) => {
            const optionIds = options
              .filter((entry) => isOfferedIn(entry, tier))
              .map(({ line }) => line.id);
            const applied = toClientQuote(applyChoice(quote, { packageId, optionIds }));
            const outcome = calculate(data, chosen, tier);
            expect(outcome).toMatchObject({
              subtotal: applied.totals.subtotal,
              quoteDiscount: applied.totals.discount,
              netTotal: applied.totals.netTotal,
              taxes: applied.totals.taxes,
              grandTotal: applied.totals.grandTotal,
              payable: applied.totals.payable,
              payments: applied.paymentStages.map(({ amount }) => amount),
            });
            expect(outcome.scopeNet + outcome.optionsNet).toBe(outcome.subtotal);
            // As the PDF compares them, before the client has changed anything.
            expect(calculate(data, initialChoice(data), tier).payable).toBe(
              client.packages?.tiers[tier]?.totals.payable,
            );
          });
        },
      ),
      { numRuns: 300 },
    );
  });

  it('is named in the summary, with the options of that package only', () => {
    const quote = buildQuote({
      language: 'en',
      packages: {
        tiers: [
          { id: 's', name: 'Small\nplan', description: '' },
          { id: 'l', name: '', description: '' },
        ],
        recommendedId: null,
        defaultId: 's',
      },
      sections: [
        buildSection([
          buildItem({ title: 'Design', unitPrice: 100_00 }),
          buildItem({ title: 'SEO', inclusion: 'optional-selected', packageIds: ['l'] }),
        ]),
      ],
    });
    const data = dataOf(quote);
    const small = summaryText(data, initialChoice(data));
    expect(small).toContain('\nChosen package: Small plan\n');
    expect(small).not.toContain('SEO');
    const large = summaryText(data, initialChoice(data), null, 1);
    expect(large).toContain('\nChosen package: Package 2\n');
    expect(large).toContain('Optional items chosen:\n- SEO');
  });
});
