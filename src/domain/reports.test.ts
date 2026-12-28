import { describe, expect, it } from 'vitest';
import { computeReceivables } from './payments';
import type { Quote } from './quote';
import { ledgerReport, profitReport, quoteReport, reportYears } from './reports';
import { createSamples } from './samples';
import { computeOverview } from './statistics';
import { sum } from './money';
import { buildItem, buildJob, buildQuote, buildSection } from './testing/builders';

const TODAY = '2026-06-01';
const quoteOf = (sequence: number, overrides: Partial<Quote> = {}) => {
  const number = `TKL-${String(sequence).padStart(3, '0')}`;
  return buildQuote({
    id: `${number}-${overrides.revision ?? 1}`,
    number,
    sections: [buildSection([buildItem({ taxRateBps: 2_000, unitCost: 40_00 })])],
    ...overrides,
  });
};
const approved = (sequence: number, overrides: Partial<Quote> = {}) =>
  quoteOf(sequence, { status: 'approved', ...overrides });
const payment = (
  id: string,
  amount: number,
  paidOn: string,
  currency: Quote['currency'] = 'TRY',
) => ({
  ...{ id, stageId: null, paidOn },
  received: { amount, currency },
});

const QUOTES = [
  approved(1, { issueDate: '2025-11-03' }),
  quoteOf(1, { revision: 2, issueDate: '2026-02-01' }),
  quoteOf(2, { status: 'sent', issueDate: '2026-03-01', validUntil: '2026-07-01' }),
  quoteOf(3, { status: 'sent', issueDate: '2026-01-01', validUntil: '2026-02-01' }),
  approved(4, { issueDate: '2026-04-01', currency: 'EUR' }),
  quoteOf(5, { status: 'rejected', issueDate: '2026-04-01' }),
];
const JOBS = [
  buildJob({
    id: 'TKL-001',
    payments: [payment('b', 20_00, '2026-01-10'), payment('a', 50_00, '2025-12-20')],
  }),
  buildJob({ id: 'TKL-004', payments: [payment('c', 120_00, '2026-05-01', 'EUR')] }),
  buildJob({ id: 'TKL-005', payments: [payment('d', 10_00, '2026-05-02')] }),
];

describe('the list of quotes', () => {
  const rows = (
    period: string | null,
    outcome: Parameters<typeof quoteReport>[1]['outcome'] = null,
  ) => quoteReport(QUOTES, { period, outcome, today: TODAY });

  it('has every quote once, by the revision that counts, oldest first', () => {
    expect(rows(null).map(({ quote, outcome }) => [quote.id, outcome])).toEqual([
      ['TKL-001-1', 'approved'],
      ['TKL-003-1', 'expired'],
      ['TKL-002-1', 'pending'],
      ['TKL-004-1', 'approved'],
      ['TKL-005-1', 'rejected'],
    ]);
    expect(rows('2026', 'approved').map(({ quote }) => quote.number)).toEqual(['TKL-004']);
    expect(rows('2024')).toEqual([]);
  });

  it('adds up to what the overview shows', () => {
    for (const period of [null, '2025', '2026']) {
      const { total, currencies } = computeOverview(QUOTES, { period, today: TODAY });
      expect(rows(period)).toHaveLength(total);
      for (const outcome of ['pending', 'approved'] as const) {
        for (const entry of currencies) {
          const matching = rows(period, outcome).filter(
            ({ quote }) => quote.currency === entry.currency,
          );
          expect(sum(matching.map(({ pricing }) => pricing.netTotal))).toBe(entry[outcome].net);
        }
      }
    }
  });
});

describe('the ledger', () => {
  const rows = (period: string | null) =>
    ledgerReport(QUOTES, JOBS, { period, today: TODAY }).map(
      ({ quote, payment: paid, date, currency, amount }) => [
        ...[paid ? 'paid' : 'left', quote.number, date, amount, currency],
      ],
    );

  it('has the payments of the year, and what is left today whatever the year is', () => {
    const left = ['left', 'TKL-001', TODAY, 50_00, 'TRY'];
    expect(rows('2025')).toEqual([['paid', 'TKL-001', '2025-12-20', 50_00, 'TRY'], left]);
    expect(rows('2026')).toEqual([
      ['paid', 'TKL-001', '2026-01-10', 20_00, 'TRY'],
      ['paid', 'TKL-004', '2026-05-01', 120_00, 'EUR'],
      // Not approved any more, but the money came in.
      ['paid', 'TKL-005', '2026-05-02', 10_00, 'TRY'],
      left,
    ]);
    expect(rows(null)).toHaveLength(5);
  });

  it('adds up to what the overview shows for approved quotes', () => {
    const all = ledgerReport(QUOTES, JOBS, { period: null, today: TODAY });
    for (const { currency, received, remaining } of computeReceivables(QUOTES, JOBS, null)
      .currencies) {
      const own = all.filter((row) => row.currency === currency && row.quote.number !== 'TKL-005');
      expect(sum(own.filter((row) => row.payment).map(({ amount }) => amount))).toBe(received);
      expect(sum(own.filter((row) => !row.payment).map(({ amount }) => amount))).toBe(remaining);
    }
  });

  it('keeps a payment in the currency it came in', () => {
    const job = buildJob({ id: 'TKL-001', payments: [payment('a', 5_00, '2025-12-20', 'USD')] });
    expect(
      ledgerReport(QUOTES.slice(0, 2), [job], { period: null, today: TODAY }).map((row) => [
        row.currency,
        row.amount,
      ]),
    ).toEqual([
      ['USD', 5_00],
      ['TRY', 120_00],
    ]);
  });
});

describe('the profit report', () => {
  it('has approved quotes with their scorecard, by their year of issue', () => {
    const job = buildJob({
      id: 'TKL-001',
      completedOn: '2026-01-31',
      actuals: [
        {
          itemId: QUOTES[0]?.sections[0]?.items[0]?.id ?? '',
          time: { quantityMilli: 2_000, unit: 'hour' },
          extraCost: null,
        },
      ],
    });
    const rows = (period: string | null) =>
      profitReport(QUOTES, [job], { period, workdayMilli: 8_000 });
    expect(rows(null).map(({ quote }) => quote.id)).toEqual(['TKL-001-1', 'TKL-004-1']);
    expect(rows('2025')).toMatchObject([
      {
        completedOn: '2026-01-31',
        card: { hasActuals: true, estimate: { profit: 60_00 }, actual: { profit: 20_00 } },
      },
    ]);
    expect(rows('2026')).toMatchObject([{ completedOn: null, card: { hasActuals: false } }]);
  });
});

describe('samples', () => {
  const { quotes, jobs } = createSamples('tr', new Date('2026-06-01T09:00:00.000Z'));
  const reports = (all: Quote[], known = jobs) => [
    quoteReport(all, { period: null, outcome: null, today: TODAY }).map(({ quote }) => quote),
    ledgerReport(all, known, { period: null, today: TODAY }).map(({ quote }) => quote),
    profitReport(all, known, { period: null, workdayMilli: 8_000 }).map(({ quote }) => quote),
  ];

  it('are in the reports as long as there is nothing else', () => {
    for (const rows of reports(quotes)) expect(rows.length).toBeGreaterThan(0);
  });

  it('are in none as soon as there is a quote of the author', () => {
    const own = quoteOf(1);
    expect(reports([...quotes, own])).toEqual([[own], [], []]);
    expect(reportYears([...quotes, own], jobs)).toEqual(['2026']);
  });
});

it('offers the years of quotes and payments, latest first', () => {
  expect(reportYears(QUOTES, JOBS)).toEqual(['2026', '2025']);
  const late = [buildJob({ id: 'TKL-004', payments: [payment('x', 1, '2027-01-02')] })];
  expect(reportYears(QUOTES, late)).toEqual(['2027', '2026', '2025']);
  expect(reportYears([], [])).toEqual([]);
});
