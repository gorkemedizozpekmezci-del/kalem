import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { statusSchema, type Quote } from './quote';
import { computeApprovedProfit, computeOverview, expiringSoon, periodsOf } from './statistics';
import { quoteArbitrary } from './testing/arbitraries';
import { buildItem, buildQuote, buildSection } from './testing/builders';

const TODAY = '2026-03-10';
const all = { period: null, today: TODAY };

let next = 0;
/** 100.00 net plus VAT, sent and still valid, under a number of its own. */
const quote = (overrides: Partial<Quote> = {}, unitPrice = 100_00, unitCost: number | null = 0) =>
  buildQuote({
    number: `TKL-2026-${String(++next).padStart(3, '0')}`,
    status: 'sent',
    issueDate: '2026-03-01',
    validUntil: '2026-04-01',
    sections: [buildSection([buildItem({ unitPrice, unitCost, taxRateBps: 2_000 })])],
    ...overrides,
  });

describe('computeOverview', () => {
  it('counts a quote once, by its latest revision that is not a draft', () => {
    const revisions = [
      quote({ number: 'A', revision: 1, status: 'rejected' }, 999_00),
      quote({ number: 'A', revision: 2, status: 'approved' }, 300_00),
      quote({ number: 'A', revision: 3, status: 'draft' }, 555_00),
      quote({ number: 'B', status: 'draft' }),
    ];
    const overview = computeOverview(revisions, all);
    expect(overview).toEqual({
      total: 2,
      counts: { draft: 1, pending: 0, expired: 0, approved: 1, rejected: 0 },
      withDraftRevision: 1,
      acceptance: { approved: 1, decided: 1, ratio: 1 },
      currencies: [
        {
          currency: 'TRY',
          pending: { count: 0, net: 0 },
          approved: { count: 1, net: 300_00 },
        },
      ],
    });
  });

  it('keeps expired quotes apart from pending ones, in count and amount', () => {
    const { counts, currencies } = computeOverview(
      [quote({ validUntil: TODAY }), quote({ validUntil: '2026-03-09' }, 700_00)],
      all,
    );
    expect(counts).toMatchObject({ pending: 1, expired: 1 });
    expect(currencies[0]?.pending).toEqual({ count: 1, net: 100_00 });
  });

  it('works out the acceptance from decided quotes only', () => {
    const quotes = [
      ...Array.from({ length: 8 }, () => quote({ status: 'approved' })),
      ...Array.from({ length: 4 }, () => quote({ status: 'rejected' })),
      quote(),
      quote({ status: 'draft' }),
    ];
    expect(computeOverview(quotes, all).acceptance).toEqual({
      approved: 8,
      decided: 12,
      ratio: 8 / 12,
    });
    expect(computeOverview([quote()], all).acceptance.ratio).toBeNull();
    expect(computeOverview([], all)).toMatchObject({ total: 0, currencies: [] });
  });

  it('adds up net amounts per currency and never across', () => {
    const { currencies } = computeOverview(
      [
        quote({ currency: 'USD' }),
        quote({ status: 'approved' }),
        quote({ currency: 'EUR' }),
        quote(),
      ],
      all,
    );
    expect(
      currencies.map((entry) => [entry.currency, entry.pending.net, entry.approved.net]),
    ).toEqual([
      ['EUR', 100_00, 0],
      ['TRY', 100_00, 100_00],
      ['USD', 100_00, 0],
    ]);
  });

  it('filters by the year in which the counted revision was issued', () => {
    const quotes = [
      quote({ number: 'A', revision: 1, status: 'approved', issueDate: '2025-12-30' }),
      quote({ number: 'A', revision: 2, status: 'draft', issueDate: '2026-01-02' }),
      quote({ issueDate: '2026-01-02' }),
    ];
    expect(periodsOf(quotes)).toEqual(['2026', '2025']);
    expect(computeOverview(quotes, { ...all, period: '2025' }).counts.approved).toBe(1);
    expect(computeOverview(quotes, { ...all, period: '2026' })).toMatchObject({
      total: 1,
      withDraftRevision: 0,
    });
    expect(computeOverview(quotes, { ...all, period: '2024' }).total).toBe(0);
  });

  it('puts every quote into exactly one place, whatever the mix', async () => {
    const mix = fc.array(
      fc.record({
        content: quoteArbitrary,
        number: fc.constantFrom('A', 'B', 'C', 'D', 'E'),
        status: fc.constantFrom(...statusSchema.options),
        currency: fc.constantFrom('TRY', 'EUR'),
        issueDate: fc.constantFrom('2025-06-01', '2026-02-01'),
        validUntil: fc.constantFrom('2026-03-09', '2026-03-10', '2026-05-01'),
      }),
      { maxLength: 12 },
    );
    await fc.assert(
      fc.property(mix, (entries) => {
        const quotes = entries.map(({ content, ...rest }, index): Quote => ({
          ...content,
          ...rest,
          currency: rest.currency === 'EUR' ? 'EUR' : 'TRY',
          revision: index + 1,
        }));
        const overview = computeOverview(quotes, all);
        const numbers = new Set(quotes.map(({ number }) => number)).size;
        expect(overview.total).toBe(numbers);
        expect(Object.values(overview.counts).reduce((a, b) => a + b, 0)).toBe(numbers);
        const years = periodsOf(quotes).map((period) =>
          computeOverview(quotes, { ...all, period }),
        );
        expect(years.reduce((count, year) => count + year.total, 0)).toBe(numbers);
        // The profit is worked out over exactly the revenue that is shown as approved.
        expect(
          computeApprovedProfit(quotes, null).map(({ currency, revenue }) => [currency, revenue]),
        ).toEqual(
          overview.currencies
            .filter(({ approved }) => approved.count > 0)
            .map(({ currency, approved }) => [currency, approved.net]),
        );
      }),
    );
  });

  it('contains no cost or profit', () => {
    const overview = computeOverview([quote({ status: 'approved' }, 100_00, 77_31)], all);
    expect(JSON.stringify(overview)).not.toMatch(/7731|2269|cost|profit|margin|revenue/i);
  });
});

describe('expiringSoon', () => {
  it('lists pending quotes of the next seven days, most urgent first', () => {
    const quotes = [
      quote({ title: 'week', validUntil: '2026-03-17' }),
      quote({ title: 'later', validUntil: '2026-03-18' }),
      quote({ title: 'today', validUntil: TODAY }),
      quote({ title: 'over', validUntil: '2026-03-09' }),
      quote({ title: 'approved', validUntil: TODAY, status: 'approved' }),
      quote({ title: 'draft', validUntil: TODAY, status: 'draft' }),
    ];
    expect(expiringSoon(quotes, TODAY).map((entry) => [entry.quote.title, entry.daysLeft])).toEqual(
      [
        ['today', 0],
        ['week', 7],
      ],
    );
  });
});

describe('computeApprovedProfit', () => {
  it('adds up approved quotes per currency and says where costs are missing', () => {
    const quotes = [
      quote({ status: 'approved' }, 100_00, 40_00),
      quote({ status: 'approved' }, 300_00, null),
      quote({ status: 'approved', currency: 'EUR' }, 50_00, 60_00),
      quote({}, 900_00, 1_00),
    ];
    expect(computeApprovedProfit(quotes, null)).toEqual([
      {
        currency: 'EUR',
        count: 1,
        missingCosts: 0,
        revenue: 50_00,
        cost: 60_00,
        profit: -10_00,
        marginRatio: -0.2,
      },
      {
        currency: 'TRY',
        count: 2,
        missingCosts: 1,
        revenue: 400_00,
        cost: 40_00,
        profit: 360_00,
        marginRatio: 0.9,
      },
    ]);
    expect(computeApprovedProfit(quotes, '2025')).toEqual([]);
  });
});
