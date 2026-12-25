import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeMargin, costShare, toProfit } from './margin';
import { computePricing } from './pricing';
import type { Quote } from './quote';
import { quoteArbitrary } from './testing/arbitraries';
import { buildItem, buildQuote, buildSection } from './testing/builders';

const analyse = (quote: Quote) => computeMargin(quote, computePricing(quote));

describe('computeMargin', () => {
  it('measures profit after discounts and before tax and withholding', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          // 10 h: sells for 1,000.00, costs 450.00
          buildItem({
            quantityMilli: 10_000,
            unitPrice: 100_00,
            unitCost: 45_00,
            taxRateBps: 2_000,
          }),
        ]),
      ],
      discount: { kind: 'percent', rateBps: 1_000 },
      withholding: { enabled: true, rateBps: 2_000 },
    });

    expect(analyse(quote)).toMatchObject({
      revenue: 900_00,
      cost: 450_00,
      profit: 450_00,
      marginRatio: 0.5,
      itemIdsMissingCost: [],
    });
  });

  it('reports lines without a cost instead of treating them as free', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          buildItem({ id: 'unknown', unitCost: null }),
          buildItem({ id: 'free', unitCost: 0 }),
        ]),
      ],
    });

    const margin = analyse(quote);

    expect(margin.itemIdsMissingCost).toEqual(['unknown']);
    expect(margin.lines[0]?.result).toBeNull();
    expect(margin.lines[1]?.result?.marginRatio).toBe(1);
  });

  it('shows losses as negative profit', () => {
    const quote = buildQuote({
      sections: [buildSection([buildItem({ unitPrice: 100_00, unitCost: 150_00 })])],
    });
    expect(analyse(quote)).toMatchObject({ profit: -50_00, marginRatio: -0.5 });
  });

  it('has no margin ratio without revenue', () => {
    expect(analyse(buildQuote()).marginRatio).toBeNull();
  });

  it('leaves unselected optional lines out of the cost', () => {
    const quote = buildQuote({
      sections: [buildSection([buildItem({ inclusion: 'optional', unitCost: 10_00 })])],
    });
    expect(analyse(quote)).toMatchObject({ cost: 0, lines: [] });
  });

  it.each([
    ['a profit', 100_00, 25_00, 0.25],
    ['no cost', 100_00, 0, 0],
    ['a loss', 100_00, 150_00, 1],
    ['a cost without revenue', 0, 10_00, 1],
    ['nothing at all', 0, 0, null],
  ])('draws the cost of %s', (_, revenue, cost, share) => {
    expect(costShare(toProfit(revenue, cost))).toBe(share);
  });

  it('always reports revenue equal to the net total', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, (quote) => {
        const margin = analyse(quote);
        expect(margin.revenue).toBe(computePricing(quote).netTotal);
        expect(margin.profit).toBe(margin.revenue - margin.cost);
      }),
    );
  });
});
