import { describe, expect, it } from 'vitest';
import type { Quote } from './quote';
import { checkBeforeSending, partOf, type SendIssue } from './send-check';
import { buildItem, buildQuote, buildSection } from './testing/builders';

const today = '2026-01-10';
const ready = buildQuote({
  client: { ...buildQuote().client, company: 'Client' },
  sections: [buildSection([buildItem()])],
});
const check = (overrides: Partial<Quote> = {}) =>
  checkBeforeSending({ ...ready, ...overrides }, today);
const stages = (...shares: number[]) =>
  shares.map((shareBps, index) => ({
    id: `p${index}`,
    label: '',
    shareBps,
    due: { kind: 'acceptance' } as const,
  }));

describe('checkBeforeSending', () => {
  it('has nothing to say about a complete quote, with or without payment stages', () => {
    expect(check()).toEqual({ blockers: [], warnings: [] });
    expect(check({ paymentStages: stages(4_000, 6_000) }).blockers).toEqual([]);
  });

  it('blocks a quote where nothing counts towards the total', () => {
    expect(check({ sections: [] }).blockers).toEqual(['no-lines']);
    const optionalOnly = [buildSection([buildItem({ inclusion: 'optional' })])];
    expect(check({ sections: optionalOnly }).blockers).toEqual(['no-lines']);
  });

  it.each([[[4_000]], [[6_000, 6_000]], [[10_000, 0]]])('blocks a plan of %j', (shares) => {
    expect(check({ paymentStages: stages(...shares) }).blockers).toEqual(['payment-plan']);
  });

  it('warns about missing details, a past date and capped discounts', () => {
    const { blockers, warnings } = check({
      title: ' ',
      client: buildQuote().client,
      validUntil: '2026-01-09',
      sections: [
        buildSection([
          buildItem({ title: 'Logo', discount: { kind: 'amount', amount: 999_00 } }),
          buildItem({
            title: 'Extra',
            inclusion: 'optional',
            discount: { kind: 'amount', amount: 999_00 },
          }),
        ]),
      ],
      discount: { kind: 'amount', amount: 1 },
    });
    expect(blockers).toEqual([]);
    expect(warnings).toEqual([
      { kind: 'no-client' },
      { kind: 'no-title' },
      { kind: 'expired' },
      { kind: 'line-discount-capped', itemTitle: 'Logo' },
      { kind: 'line-discount-capped', itemTitle: 'Extra' },
      { kind: 'quote-discount-capped' },
    ]);
  });
});

describe('partOf', () => {
  it.each([
    ['payment', 'payment-plan'],
    ['items', 'no-lines'],
    ['client', { kind: 'no-client' }],
    ['general', { kind: 'no-title' }],
    ['general', { kind: 'expired' }],
    ['items', { kind: 'quote-discount-capped' }],
    ['items', { kind: 'line-discount-capped', itemTitle: '' }],
    ['items', { kind: 'lines-without-price', itemTitles: [] }],
  ] as const)('is %s for %j', (part, issue) => {
    expect(partOf(typeof issue === 'object' ? ({ ...issue } as SendIssue) : issue)).toBe(part);
  });
});
