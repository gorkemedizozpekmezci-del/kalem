import * as fc from 'fast-check';
import type { Discount, LineItem, Packages, Quote } from '../quote';
import { buildItem, buildQuote, buildSection } from './builders';

const rateBps = fc.integer({ min: 0, max: 10_000 });

const discount: fc.Arbitrary<Discount | null> = fc.oneof(
  fc.constant(null),
  rateBps.map((rate): Discount => ({ kind: 'percent', rateBps: rate })),
  fc.integer({ min: 0, max: 5_000_000 }).map((amount): Discount => ({ kind: 'amount', amount })),
);

const item: fc.Arbitrary<LineItem> = fc
  .record({
    quantityMilli: fc.integer({ min: 0, max: 500_000 }),
    unitPrice: fc.integer({ min: 0, max: 2_000_000 }),
    unitCost: fc.option(fc.integer({ min: 0, max: 2_000_000 })),
    taxRateBps: fc.constantFrom(0, 100, 1_000, 2_000),
    discount,
    inclusion: fc.constantFrom('included', 'optional', 'optional-selected'),
  })
  .map((overrides) => buildItem(overrides));

export const quoteArbitrary: fc.Arbitrary<Quote> = fc
  .record({
    sections: fc.array(
      fc.array(item, { maxLength: 6 }).map((items) => buildSection(items)),
      { maxLength: 4 },
    ),
    discount,
    withholding: fc.record({ enabled: fc.boolean(), rateBps }),
  })
  .map((overrides) => buildQuote(overrides));

/** Quotes with two or three packages, and lines in any combination of them. */
export const packagedQuoteArbitrary: fc.Arbitrary<Quote> = fc
  .record({
    quote: quoteArbitrary,
    tierIds: fc.constantFrom<string[][]>(['a', 'b'], ['a', 'b', 'c']),
    memberships: fc.array(fc.option(fc.subarray(['a', 'b', 'c'])), {
      minLength: 24,
      maxLength: 24,
    }),
  })
  .chain(({ quote, tierIds, memberships }) =>
    fc.constantFrom(...tierIds).map((defaultId): Quote => {
      const packages: Packages = {
        tiers: tierIds.map((id) => ({ id, name: `Package ${id}`, description: '' })),
        recommendedId: null,
        defaultId,
      };
      let index = 0;
      const packageIds = () => memberships[index++]?.filter((id) => tierIds.includes(id)) ?? null;
      const sections = quote.sections.map((section) => ({
        ...section,
        items: section.items.map((line) => ({ ...line, packageIds: packageIds() })),
      }));
      return { ...quote, packages, sections };
    }),
  );

/** Between 1 and 12 positive shares that add up to exactly 100%. */
export const balancedSharesArbitrary: fc.Arbitrary<number[]> = fc
  .uniqueArray(fc.integer({ min: 1, max: 9_999 }), { maxLength: 11 })
  .map((cuts) => {
    const points = [0, ...cuts.toSorted((a, b) => a - b), 10_000];
    return points.slice(1).map((point, index) => point - (points[index] ?? 0));
  });
