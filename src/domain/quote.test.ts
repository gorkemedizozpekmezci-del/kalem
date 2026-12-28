import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeMargin } from './margin';
import { computePricing } from './pricing';
import { LIMITS, maxQuantityMilli, maxUnitAmount, quoteSchema, type Quote } from './quote';
import { quoteArbitrary } from './testing/arbitraries';
import { buildItem, buildMilestone, buildQuote, buildSection } from './testing/builders';

const signatureOf = (length: number) => 'data:image/png;base64,'.padEnd(length, 'A');
const isValid = (quote: unknown) => quoteSchema.safeParse(quote).success;
const withItem = (overrides: Parameters<typeof buildItem>[0]) =>
  buildQuote({ sections: [buildSection([buildItem(overrides)])] });

describe('quoteSchema', () => {
  it('survives a JSON round trip unchanged', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, (quote) => {
        expect(quoteSchema.parse(JSON.parse(JSON.stringify(quote)))).toEqual(quote);
      }),
    );
  });

  it('accepts a signature up to its limit, in the formats of a logo', () => {
    for (const type of ['png', 'jpeg', 'webp']) {
      const signatureDataUrl = `data:image/${type};base64,AAAA`;
      expect(isValid(buildQuote({ signatureDataUrl }))).toBe(true);
    }
    expect(isValid(buildQuote({ signatureDataUrl: signatureOf(150_000) }))).toBe(true);
  });

  it.each([
    ['a fractional price', { unitPrice: 10.5 }],
    ['a negative price', { unitPrice: -1 }],
    ['a NaN quantity', { quantityMilli: Number.NaN }],
    ['a fractional cost', { unitCost: 0.1 }],
    ['a tax rate above 100%', { taxRateBps: 10_001 }],
    ['a line amount beyond the limit', { unitPrice: 10_000_000_000, quantityMilli: 100_000_000 }],
    ['a line cost beyond the limit', { unitCost: 10_000_000_000, quantityMilli: 100_000_000 }],
  ])('rejects %s without throwing', (_, overrides) => {
    expect(isValid(withItem(overrides))).toBe(false);
  });

  it.each<[string, Partial<Quote>]>([
    ['an impossible date', { issueDate: '2026-02-30' }],
    [
      'a malformed accent color',
      { brand: { accentColor: 'red', logoDataUrl: null, design: 'classic' } },
    ],
    [
      'an SVG logo',
      {
        brand: {
          accentColor: '#000000',
          logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
          design: 'classic',
        },
      },
    ],
    ['an SVG signature', { signatureDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }],
    ['a signature from the web', { signatureDataUrl: 'https://example.com/signature.png' }],
    ['a signature that is too large', { signatureDataUrl: signatureOf(150_001) }],
    [
      'a payment stage tied to an unknown milestone',
      {
        paymentStages: [
          { id: 'p', label: '', shareBps: 10_000, due: { kind: 'milestone', milestoneId: 'x' } },
        ],
      },
    ],
    [
      'duplicate line ids across sections',
      {
        sections: [buildSection([buildItem({ id: 'x' })]), buildSection([buildItem({ id: 'x' })])],
      },
    ],
  ])('rejects %s', (_, overrides) => {
    expect(isValid(buildQuote(overrides))).toBe(false);
  });

  it('accepts a payment stage tied to an existing milestone', () => {
    const quote = buildQuote({
      schedule: { startDate: null, skipWeekends: true, milestones: [buildMilestone({ id: 'm' })] },
      paymentStages: [
        { id: 'p', label: '', shareBps: 10_000, due: { kind: 'milestone', milestoneId: 'm' } },
      ],
    });
    expect(isValid(quote)).toBe(true);
  });

  it('only accepts quotes the engine can price, even at every limit at once', () => {
    const quote = buildQuote({
      sections: Array.from({ length: LIMITS.sections }, () =>
        buildSection(
          Array.from({ length: LIMITS.itemsPerSection }, () =>
            buildItem({
              unitPrice: 10_000_000_000,
              unitCost: 10_000_000_000,
              quantityMilli: 100_000,
              taxRateBps: 10_000,
            }),
          ),
        ),
      ),
    });
    expect(isValid(quote)).toBe(true);
    const pricing = computePricing(quote);
    expect(pricing.payable).toBe(4_000_000_000_000_000);
    expect(computeMargin(quote, pricing).profit).toBe(0);
  });
});

describe('line limits', () => {
  it('tell the editor the largest value the schema accepts', () => {
    for (const quantityMilli of [0, 1, 333, 100_000, LIMITS.quantityMilli]) {
      expect(isValid(withItem({ quantityMilli, unitPrice: maxUnitAmount(quantityMilli) }))).toBe(
        true,
      );
    }
    for (const unitPrice of [0, 1, 777_777, LIMITS.unitAmount]) {
      expect(isValid(withItem({ unitPrice, quantityMilli: maxQuantityMilli(unitPrice) }))).toBe(
        true,
      );
    }
  });
});
