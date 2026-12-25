import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sum } from './money';
import { computePricing, isDiscountCapped } from './pricing';
import { quoteArbitrary } from './testing/arbitraries';
import { buildItem, buildQuote, buildSection } from './testing/builders';

describe('computePricing', () => {
  it('follows the agreed order: discount, then tax on the net, then withholding on the net', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          // 40 h x 1,500.00 = 60,000.00, minus 10% = 54,000.00
          buildItem({
            quantityMilli: 40_000,
            unitPrice: 1_500_00,
            taxRateBps: 2_000,
            discount: { kind: 'percent', rateBps: 1_000 },
          }),
          // 2.5 days x 8,000.00 = 20,000.00
          buildItem({
            unit: 'day',
            quantityMilli: 2_500,
            unitPrice: 8_000_00,
            taxRateBps: 2_000,
          }),
        ]),
        // 1 x 6,000.00
        buildSection([buildItem({ unit: 'fixed', unitPrice: 6_000_00, taxRateBps: 1_000 })]),
      ],
      discount: { kind: 'amount', amount: 8_000_00 },
      withholding: { enabled: true, rateBps: 2_000 },
    });

    const pricing = computePricing(quote);

    expect(pricing.subtotal).toBe(80_000_00);
    expect(pricing.sectionTotals.map((section) => section.net)).toEqual([74_000_00, 6_000_00]);
    expect(pricing.netTotal).toBe(72_000_00);
    // The 10% effective quote discount reaches both tax bases.
    expect(pricing.taxes).toEqual([
      { rateBps: 1_000, base: 5_400_00, amount: 540_00 },
      { rateBps: 2_000, base: 66_600_00, amount: 13_320_00 },
    ]);
    expect(pricing.grandTotal).toBe(85_860_00);
    expect(pricing.withholding).toBe(14_400_00);
    expect(pricing.payable).toBe(71_460_00);
  });

  it('counts optional lines only when they are selected', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          buildItem({ unitPrice: 100_00 }),
          buildItem({ unitPrice: 30_00, inclusion: 'optional-selected' }),
          buildItem({ id: 'offered', unitPrice: 7_00, inclusion: 'optional' }),
        ]),
      ],
    });

    const pricing = computePricing(quote);

    expect(pricing.payable).toBe(130_00);
    expect(pricing.optionalLines).toEqual([
      { itemId: 'offered', gross: 7_00, discount: 0, net: 7_00 },
    ]);
  });

  it('caps fixed discounts at their base instead of going negative', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          buildItem({ unitPrice: 50_00, discount: { kind: 'amount', amount: 80_00 } }),
          buildItem({ unitPrice: 20_00 }),
        ]),
      ],
      discount: { kind: 'amount', amount: 999_00 },
    });

    const pricing = computePricing(quote);

    expect(pricing.lines[0]?.net).toBe(0);
    expect(pricing.subtotal).toBe(20_00);
    expect(pricing.quoteDiscount).toBe(20_00);
    expect(pricing.payable).toBe(0);
  });

  it('rounds tax once per rate rather than per line', () => {
    // 3 x 0.03 at 20%: per line this would be 3 x round(0.006) = 0.03.
    const lines = [1, 2, 3].map(() => buildItem({ unitPrice: 3, taxRateBps: 2_000 }));
    expect(computePricing(buildQuote({ sections: [buildSection(lines)] })).taxTotal).toBe(2);
  });

  it('ignores the withholding rate while withholding is disabled', () => {
    const quote = buildQuote({
      sections: [buildSection([buildItem()])],
      withholding: { enabled: false, rateBps: 2_000 },
    });
    expect(computePricing(quote).withholding).toBe(0);
  });

  it('prices an empty quote at zero', () => {
    const pricing = computePricing(buildQuote({ discount: { kind: 'amount', amount: 100 } }));
    expect(pricing).toMatchObject({ subtotal: 0, quoteDiscount: 0, taxes: [], payable: 0 });
  });

  it('keeps every total consistent for any quote', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, (quote) => {
        const pricing = computePricing(quote);

        expect(sum(pricing.sectionTotals.map((section) => section.net))).toBe(pricing.subtotal);
        expect(sum(pricing.lines.map((line) => line.revenue))).toBe(pricing.netTotal);
        expect(sum(pricing.taxes.map((tax) => tax.base))).toBe(pricing.netTotal);
        expect(pricing.payable).toBe(pricing.netTotal + pricing.taxTotal - pricing.withholding);

        const amounts = [
          pricing.payable,
          pricing.netTotal,
          ...pricing.lines.flatMap((line) => [line.net, line.revenue]),
          ...pricing.taxes.flatMap((tax) => [tax.base, tax.amount]),
        ];
        expect(amounts.every((amount) => Number.isSafeInteger(amount) && amount >= 0)).toBe(true);
      }),
    );
  });
});

describe('isDiscountCapped', () => {
  it('flags only fixed discounts larger than their base', () => {
    expect(isDiscountCapped(100, { kind: 'amount', amount: 101 })).toBe(true);
    expect(isDiscountCapped(100, { kind: 'amount', amount: 100 })).toBe(false);
    expect(isDiscountCapped(100, { kind: 'percent', rateBps: 10_000 })).toBe(false);
    expect(isDiscountCapped(100, null)).toBe(false);
  });
});
