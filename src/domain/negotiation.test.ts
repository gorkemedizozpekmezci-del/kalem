import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyConcession,
  discountForTarget,
  discountLimit,
  effectiveRate,
  evaluate,
  suggestScopes,
  type TargetBasis,
} from './negotiation';
import { computePricing } from './pricing';
import { quoteSchema, type LineItem, type Quote } from './quote';
import { quoteArbitrary } from './testing/arbitraries';
import { buildItem, buildQuote, buildSection } from './testing/builders';

const RED_LINE = 2_000;
const quoteOf = (items: Partial<LineItem>[], overrides: Partial<Quote> = {}) =>
  buildQuote({ sections: [buildSection(items.map((item) => buildItem(item)))], ...overrides });
const withDiscount = (quote: Quote, discount: Quote['discount']) =>
  applyConcession(quote, { kind: 'discount', discount });

/** Sells for 1,000.00 and costs 600.00; with tax, the client pays 1,200.00. */
const simple = quoteOf([
  { id: 'big', unitPrice: 700_00, unitCost: 450_00, taxRateBps: 2_000 },
  { id: 'small', unitPrice: 300_00, unitCost: 150_00, taxRateBps: 2_000 },
]);

describe('what a discount does', () => {
  it('puts the result on the right side of the red line', () => {
    const at = (rateBps: number) =>
      evaluate(withDiscount(simple, { kind: 'percent', rateBps }), RED_LINE);
    expect(at(0)).toMatchObject({ profit: { profit: 400_00, marginRatio: 0.4 }, standing: 'ok' });
    expect(at(2_500)).toMatchObject({
      profit: { profit: 150_00, marginRatio: 0.2 },
      standing: 'ok',
    });
    expect(at(2_501).standing).toBe('below');
    expect(at(4_000)).toMatchObject({ profit: { profit: 0 }, standing: 'below' });
    expect(at(4_001).standing).toBe('loss');
    expect(evaluate(withDiscount(simple, { kind: 'percent', rateBps: 4_000 }), 0).standing).toBe(
      'ok',
    );
  });

  it('is limited by the cost and by the red line', () => {
    const outcome = evaluate(simple, RED_LINE);
    expect(discountLimit(outcome, 0)).toEqual({ amount: 400_00, rateBps: 4_000 });
    expect(discountLimit(outcome, RED_LINE)).toEqual({ amount: 250_00, rateBps: 2_500 });
    expect(discountLimit(outcome, 5_000)).toBeNull();
    expect(discountLimit(evaluate(buildQuote(), RED_LINE), 0)).toBeNull();
  });

  it('is limited at exactly that amount, for any quote', () => {
    return fc.assert(
      fc.property(quoteArbitrary, fc.integer({ min: 0, max: 9_000 }), (quote, redLine) => {
        const limit = discountLimit(evaluate(quote, redLine), redLine);
        const at = (amount: number) =>
          evaluate(withDiscount(quote, { kind: 'amount', amount }), redLine).standing;
        if (limit === null) {
          if (computePricing(quote).subtotal > 0) expect(at(0)).not.toBe('ok');
          return;
        }
        expect(at(limit.amount)).toBe('ok');
        if (limit.amount < computePricing(quote).subtotal)
          expect(at(limit.amount + 1)).not.toBe('ok');
        const { rateBps } = limit;
        expect(evaluate(withDiscount(quote, { kind: 'percent', rateBps }), redLine).standing).toBe(
          'ok',
        );
      }),
    );
  });

  it('says how many costs are missing', () => {
    const quote = quoteOf([{ unitCost: 10_00 }, {}, { inclusion: 'optional' }]);
    expect(evaluate(quote, RED_LINE)).toMatchObject({ missingCosts: 1, standing: 'ok' });
  });

  it('does not lose precision with the largest amounts', () => {
    const items = Array.from({ length: 50 }, () => ({
      ...{ quantityMilli: 100_000, unitPrice: 10_000_000_000, unitCost: 10_000_000_000 },
    }));
    const outcome = evaluate(quoteOf(items), 9_000);
    expect(outcome.standing).toBe('below');
    expect(discountLimit(outcome, 9_000)).toBeNull();
    expect(discountLimit(outcome, 0)).toEqual({ amount: 0, rateBps: 0 });
  });

  it('is shown as a rate of the price', () => {
    const rate = (discount: Quote['discount'], quote = simple) =>
      effectiveRate(computePricing(withDiscount(quote, discount)));
    expect(rate(null)).toBe(0);
    expect(rate({ kind: 'percent', rateBps: 1_234 })).toBe(1_234);
    expect(rate({ kind: 'amount', amount: 333_33 })).toBe(3_333);
    expect(rate(null, buildQuote())).toBe(0);
  });
});

describe('a target', () => {
  const reached = (quote: Quote, basis: TargetBasis, target: number) => {
    const pricing = computePricing(withDiscount(quote, discountForTarget(quote, basis, target)));
    return basis === 'net' ? pricing.netTotal : pricing.payable;
  };

  it('is what the client pays, or the amount before tax', () => {
    expect(discountForTarget(simple, 'payable', 900_00)).toEqual({
      kind: 'amount',
      amount: 250_00,
    });
    expect(discountForTarget(simple, 'net', 900_00)).toEqual({ kind: 'amount', amount: 100_00 });
    expect(reached(simple, 'payable', 0)).toBe(0);
  });

  it('replaces the discount the quote has', () => {
    const discounted = withDiscount(simple, { kind: 'percent', rateBps: 5_000 });
    expect(discountForTarget(discounted, 'net', 900_00)).toEqual({
      kind: 'amount',
      amount: 100_00,
    });
    expect(discountForTarget(discounted, 'net', 1_000_00)).toBeNull();
  });

  it('above the full price gives no discount', () => {
    expect(discountForTarget(simple, 'payable', 1_200_01)).toBeNull();
    expect(discountForTarget(buildQuote(), 'payable', 100_00)).toBeNull();
  });

  it('is met as closely as any discount can, for any quote', () => {
    const price = fc.integer({ min: 0, max: 60 });
    const small = fc
      .record({
        prices: fc.array(fc.tuple(price, fc.constantFrom(0, 100, 1_000, 2_000, 10_000)), {
          maxLength: 5,
        }),
        withholding: fc.record({
          enabled: fc.boolean(),
          rateBps: fc.integer({ min: 0, max: 10_000 }),
        }),
      })
      .map(({ prices, withholding }) =>
        quoteOf(
          prices.map(([unitPrice, taxRateBps]) => ({ unitPrice, taxRateBps })),
          { withholding },
        ),
      );
    return fc.assert(
      fc.property(small, fc.integer({ min: 0, max: 700 }), (quote, target) => {
        const all = Array.from({ length: computePricing(quote).subtotal + 1 }, (_, amount) =>
          Math.abs(
            computePricing(withDiscount(quote, { kind: 'amount', amount })).payable - target,
          ),
        );
        expect(Math.abs(reached(quote, 'payable', target) - target)).toBe(Math.min(...all));
      }),
      { numRuns: 500 },
    );
  });

  it('is met to within rounding for realistic amounts', () => {
    return fc.assert(
      fc.property(quoteArbitrary, fc.double({ min: 0, max: 1, noNaN: true }), (quote, share) => {
        const full = computePricing(withDiscount(quote, null)).payable;
        const target = Math.round(full * share);
        expect(Math.abs(reached(quote, 'payable', target) - target)).toBeLessThanOrEqual(3);
      }),
    );
  });
});

describe('a smaller scope', () => {
  const lines = (quote: Quote, target: number) =>
    suggestScopes(quote, target, RED_LINE).map(({ itemIds }) => itemIds);
  const priced = (prices: Record<string, number>, overrides: Partial<Quote> = {}) =>
    quoteOf(
      Object.entries(prices).map(([id, unitPrice]) => ({ id, unitPrice, unitCost: 0 })),
      overrides,
    );

  it('comes close to the target with at most three lines, the simplest first', () => {
    const quote = priced({ a: 500_00, b: 200_00, c: 200_00, d: 100_00, e: 100_00 });
    // Without 300.00: b + d and the like need two lines, a alone is too much.
    const [first, second, third] = suggestScopes(quote, 800_00, RED_LINE);
    expect(first?.itemIds).toEqual(['b', 'd']);
    expect(first?.outcome.pricing.payable).toBe(800_00);
    expect(second?.outcome.pricing.payable).toBe(800_00);
    expect(third?.itemIds).toHaveLength(2);
    // Within one percent of the target, fewer lines come first.
    const close = priced({ a: 500_00, b: 300_00, c: 299_00, d: 1_00 });
    expect(lines(close, 800_00).map(({ length }) => length)).toEqual([1, 1, 2]);
  });

  it('prefers the lines that cost the most when the price is the same', () => {
    const quote = quoteOf([
      { id: 'main', unitPrice: 800_00, unitCost: 100_00 },
      { id: 'cheap', unitPrice: 200_00, unitCost: 20_00 },
      { id: 'dear', unitPrice: 200_00, unitCost: 180_00 },
    ]);
    const [first] = suggestScopes(quote, 1_000_00, RED_LINE);
    expect(first).toMatchObject({
      itemIds: ['dear'],
      outcome: { profit: { profit: 880_00, marginRatio: 0.88 }, standing: 'ok' },
    });
  });

  it('never takes everything, nor lines the client chooses anyway', () => {
    expect(lines(priced({ only: 100_00 }), 50_00)).toEqual([]);
    const quote = quoteOf([
      { id: 'chosen', inclusion: 'optional-selected' },
      { id: 'offered', inclusion: 'optional' },
      { id: 'free', unitPrice: 0 },
      { id: 'included' },
    ]);
    expect(lines(quote, 100_00)).toEqual([['included']]);
    // Nothing to do, or nothing that would help.
    expect(lines(quote, 200_00)).toEqual([]);
    expect(lines(quote, 190_00)).toEqual([]);
  });

  it('estimates well enough: the exact amounts are improvements too', () => {
    return fc.assert(
      fc.property(quoteArbitrary, fc.double({ min: 0.3, max: 1, noNaN: true }), (quote, share) => {
        const { payable } = computePricing(quote);
        const target = Math.round(payable * share);
        const suggestions = suggestScopes(quote, target, RED_LINE);
        expect(suggestions.length).toBeLessThanOrEqual(3);
        for (const { itemIds, outcome } of suggestions) {
          expect(new Set(itemIds).size).toBe(itemIds.length);
          expect(itemIds.length).toBeLessThanOrEqual(3);
          const distance = Math.abs(outcome.pricing.payable - target);
          expect(distance).toBeLessThanOrEqual(payable - target + 5);
          expect(outcome.pricing.lines.length).toBeGreaterThan(0);
        }
      }),
    );
  });

  it('answers at once for a very long quote', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({
      unitPrice: 1_000 + i * 37,
      unitCost: 5,
    }));
    const quote = buildQuote({
      sections: Array.from({ length: 40 }, () => buildSection(items.map((i) => buildItem(i)))),
    });
    const start = performance.now();
    expect(suggestScopes(quote, computePricing(quote).payable - 7_000, RED_LINE)).toHaveLength(3);
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

describe('applying it', () => {
  it('changes only the discount, or only which lines are optional', () => {
    const quote = withDiscount(simple, { kind: 'percent', rateBps: 500 });
    expect(withDiscount(quote, null)).toEqual(simple);
    const reduced = applyConcession(quote, { kind: 'scope', itemIds: ['small'] });
    expect(reduced.discount).toEqual(quote.discount);
    expect(reduced.sections[0]?.items.map(({ id, inclusion }) => [id, inclusion])).toEqual([
      ['big', 'included'],
      ['small', 'optional'],
    ]);
    expect(quoteSchema.safeParse(reduced).success).toBe(true);
    expect(quote.sections).toEqual(simple.sections);
  });
});
