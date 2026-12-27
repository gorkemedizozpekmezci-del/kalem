import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Job } from './job';
import { isJobEmpty, jobSchema } from './job';
import { agreedRevision, groupFamilies, type QuoteFamily } from './lifecycle';
import { sum } from './money';
import { toPaymentSummary } from './payment-summary';
import {
  addPayment,
  changePaymentDate,
  computeBalance,
  computeReceivables,
  markPaid,
  removePayment,
} from './payments';
import { computePricing } from './pricing';
import type { PaymentStage, Quote } from './quote';
import { balancedSharesArbitrary } from './testing/arbitraries';
import { buildAccount, buildItem, buildJob, buildQuote, buildSection } from './testing/builders';

const NUMBER = 'TKL-2026-001';
const NOW = '2026-06-01T10:00:00.000Z';
const stage = (id: string, shareBps: number): PaymentStage => ({
  id,
  label: '',
  shareBps,
  due: { kind: 'acceptance' },
});
/** `total` is what the client pays. */
const quoteOf = (total: number, overrides: Partial<Quote> = {}) =>
  buildQuote({
    status: 'approved',
    sections: [buildSection([buildItem({ unitPrice: total, taxRateBps: 0, unitCost: 777_31 })])],
    paymentStages: [stage('a', 5_000), stage('b', 5_000)],
    ...overrides,
  });
const familyOf = (...quotes: Quote[]): QuoteFamily => {
  const [family] = groupFamilies(quotes);
  if (!family) throw new Error('No quotes');
  return family;
};
let next = 0;
const pay = (quote: Quote, job: Job | null, key: string) =>
  markPaid(familyOf(quote), job, key, { id: `p${++next}`, now: NOW, today: '2026-06-01' });
const openOf = (quote: Quote, job: Job | null) =>
  computeBalance(quote, job).rows.map(({ key, open }) => [key, open]);

describe('the balance', () => {
  it('goes down stage by stage', () => {
    const quote = quoteOf(1_000);
    expect(computeBalance(quote, null)).toMatchObject({ received: 0, remaining: 1_000 });
    const first = pay(quote, null, 'stage:a');
    expect(jobSchema.parse(first)).toEqual(first);
    expect(first.payments).toMatchObject([
      { stageId: 'a', received: { amount: 500, currency: 'TRY' }, paidOn: '2026-06-01' },
    ]);
    expect(computeBalance(quote, first)).toMatchObject({ received: 500, remaining: 500 });
    const both = pay(quote, first, 'stage:b');
    expect(computeBalance(quote, both)).toMatchObject({
      ...{ received: 1_000, remaining: 0, overpaid: 0 },
      rows: [{ key: 'stage:a' }, { key: 'stage:b' }],
    });
  });

  it('is what the client pays: with tax and without what is withheld', () => {
    const item = buildItem({ unitPrice: 1_000_00, taxRateBps: 2_000 });
    const quote = quoteOf(0, {
      sections: [buildSection([item])],
      withholding: { enabled: true, rateBps: 2_000 },
    });
    expect(computeBalance(quote, null).payable).toBe(1_000_00);
    expect(computeBalance(quote, null).payable).toBe(computePricing(quote).payable);
  });

  it('has a single row without a payment plan', () => {
    const quote = quoteOf(1_000, { paymentStages: [] });
    expect(openOf(quote, null)).toEqual([['whole', 1_000]]);
    const paid = pay(quote, null, 'whole');
    expect(paid.payments).toMatchObject([{ stageId: null }]);
    expect(computeBalance(quote, paid)).toMatchObject({ remaining: 0, rows: [{ kind: 'whole' }] });
  });

  it('refuses what is paid already or not there', () => {
    const quote = quoteOf(1_000);
    const paid = pay(quote, null, 'stage:a');
    for (const key of ['stage:a', 'stage:x', 'difference', 'whole']) {
      expect(() => pay(quote, paid, key), key).toThrow('nothing left to pay');
    }
    expect(() => pay({ ...quote, status: 'sent' }, null, 'stage:a')).toThrow();
  });
});

describe('after a revision', () => {
  const half = pay(quoteOf(1_000), null, 'stage:a');
  const all = pay(quoteOf(1_000), half, 'stage:b');

  it('keeps what was paid, and asks for a higher total at the end', () => {
    const raised = quoteOf(1_200);
    expect(computeBalance(raised, half)).toMatchObject({ received: 500, remaining: 700 });
    expect(openOf(raised, half)).toEqual([
      ['stage:a', 0],
      ['stage:b', 600],
    ]);
    const second = pay(raised, half, 'stage:b');
    expect(openOf(raised, second).at(-1)).toEqual(['difference', 100]);
    const settled = pay(raised, second, 'difference');
    expect(computeBalance(raised, settled)).toMatchObject({ received: 1_200, remaining: 0 });
    expect(computeBalance(raised, settled).rows.map(({ kind }) => kind)).toEqual([
      'stage',
      'stage',
      'other',
    ]);
  });

  it('takes what was paid too much off the next stage', () => {
    const lowered = quoteOf(800);
    expect(openOf(lowered, half)).toEqual([
      ['stage:a', 0],
      ['stage:b', 300],
    ]);
    expect(computeBalance(lowered, pay(lowered, half, 'stage:b'))).toMatchObject({
      ...{ received: 800, remaining: 0, overpaid: 0 },
    });
  });

  it('never owes less than nothing, and names an overpayment', () => {
    const lowered = quoteOf(700);
    expect(computeBalance(lowered, all)).toMatchObject({ remaining: 0, overpaid: 300 });
    const tiny = quoteOf(100);
    expect(computeBalance(tiny, half)).toMatchObject({ remaining: 0, overpaid: 400 });
    expect(openOf(tiny, half)).toEqual([
      ['stage:a', 0],
      ['stage:b', 0],
    ]);
    expect(() => pay(tiny, half, 'stage:b')).toThrow('nothing left to pay');
  });

  it('does not lose the payment of a stage that is gone', () => {
    const other = quoteOf(1_000, { paymentStages: [stage('b', 3_000), stage('c', 7_000)] });
    const balance = computeBalance(other, half);
    expect(balance).toMatchObject({ received: 500, remaining: 500 });
    expect(balance.rows.map(({ kind, open }) => [kind, open])).toEqual([
      ['stage', 300],
      ['stage', 200],
      ['other', 0],
    ]);
  });

  it('keeps payments of another currency out of the totals', () => {
    const euro = quoteOf(1_000, { currency: 'EUR' });
    expect(computeBalance(euro, half)).toMatchObject({
      ...{ received: 0, remaining: 1_000, overpaid: 0, hasForeignPayments: true },
      rows: [{ payment: null }, { payment: null }, { kind: 'other', planned: null }],
    });
    expect(computeReceivables([euro], [half], null)).toMatchObject({
      currencies: [{ currency: 'EUR', received: 0 }],
      foreignCount: 1,
    });
  });

  it('counts by the latest approved one', () => {
    const r1 = quoteOf(1_000, { id: 'r1', revision: 1 });
    const r2 = quoteOf(2_000, { id: 'r2', revision: 2 });
    const agreed = (status: Quote['status']) => agreedRevision(familyOf(r1, { ...r2, status }));
    expect(agreed('approved')?.id).toBe('r2');
    for (const status of ['draft', 'sent', 'rejected'] as const) {
      expect(agreed(status)?.id, status).toBe('r1');
    }
    expect(agreedRevision(familyOf({ ...r1, status: 'sent' }))).toBeNull();
  });
});

it('always adds up, whatever was paid before the total has changed', async () => {
  await fc.assert(
    fc.property(
      balancedSharesArbitrary,
      fc.array(fc.tuple(fc.integer({ min: 0, max: 9_999_999 }), fc.nat()), {
        minLength: 1,
        maxLength: 4,
      }),
      (shares, steps) => {
        let job: Job | null = null;
        const paymentStages = shares.map((share, index) => stage(`s${index}`, share));
        for (const [total, choice] of steps) {
          const quote = quoteOf(total, { paymentStages });
          const open = computeBalance(quote, job).rows.filter((row) => row.open > 0);
          const row = open[choice % Math.max(1, open.length)];
          if (row) job = pay(quote, job, row.key);
          const { payable, received, remaining, overpaid, rows } = computeBalance(quote, job);
          expect(payable + overpaid).toBe(received + remaining);
          expect(Math.min(remaining, overpaid)).toBe(0);
          expect(sum(rows.map((entry) => entry.open))).toBeLessThanOrEqual(remaining);
          expect(rows.filter(({ payment }) => payment)).toHaveLength(job?.payments.length ?? 0);
        }
        // Row by row, everything can be paid, and nothing more than that.
        const quote = quoteOf(steps.at(-1)?.[0] ?? 0, { paymentStages });
        for (;;) {
          const row = computeBalance(quote, job).rows.find((entry) => entry.open > 0);
          if (!row) break;
          job = pay(quote, job, row.key);
        }
        expect(computeBalance(quote, job).remaining).toBe(0);
      },
    ),
  );
});

describe('a noted payment', () => {
  const job = pay(quoteOf(1_000), null, 'stage:a');
  const [payment] = job.payments;
  if (!payment) throw new Error('No payment');

  it('can get another date, be removed and come back', () => {
    const later = '2026-06-02T10:00:00.000Z';
    const changed = changePaymentDate(job, payment.id, '2026-05-20', later);
    expect(changed).toEqual({
      ...job,
      payments: [{ ...payment, paidOn: '2026-05-20' }],
      updatedAt: later,
    });
    const removed = removePayment(changed, payment.id, later);
    expect(isJobEmpty(removed)).toBe(true);
    expect(addPayment(NUMBER, null, payment, NOW)).toEqual(job);
    expect(() => addPayment(NUMBER, job, payment, NOW)).toThrow('Already noted');
    expect(isJobEmpty(buildJob({ completedOn: '2026-06-01' }))).toBe(false);
  });

  it('is written with its fields in the order of the schema', () => {
    // An import compares jobs as text.
    const again = addPayment(NUMBER, job, { ...payment, id: 'other' }, NOW);
    for (const written of [job, again, changePaymentDate(job, payment.id, '2026-05-20', NOW)]) {
      expect(JSON.stringify(jobSchema.parse(written))).toBe(JSON.stringify(written));
    }
  });
});

describe('the receivables', () => {
  const quotes = [
    quoteOf(1_000, { id: '1', number: 'A' }),
    quoteOf(500, { id: '2', number: 'B' }),
    quoteOf(900, { id: '3', number: 'C', currency: 'EUR', issueDate: '2025-05-05' }),
    quoteOf(700, { id: '4', number: 'D', status: 'sent' }),
  ];
  const paid = (id: string, amount: number) => {
    const received = { amount, currency: 'TRY' as const };
    return buildJob({ id, payments: [{ id, stageId: 'a', received, paidOn: '2026-05-05' }] });
  };

  it('add up per currency, without setting an overpayment against other quotes', () => {
    const { currencies, foreignCount } = computeReceivables(
      quotes,
      [paid('A', 400), paid('B', 800), paid('D', 700)],
      null,
    );
    expect(currencies).toEqual([
      { currency: 'EUR', count: 1, payable: 900, received: 0, remaining: 900, overpaid: 0 },
      { currency: 'TRY', count: 2, payable: 1_500, received: 1_200, remaining: 600, overpaid: 300 },
    ]);
    expect(foreignCount).toBe(0);
  });

  it('follow the year of the quote', () => {
    const of = (period: string) =>
      computeReceivables(quotes, [], period).currencies.map(({ currency }) => currency);
    expect([of('2025'), of('2026'), of('2024')]).toEqual([['EUR'], ['TRY'], []]);
  });
});

describe('the summary for the client', () => {
  const quote = quoteOf(1_000, { bank: buildAccount({ holder: 'Old' }) });
  const job = { ...pay(quote, null, 'stage:a'), completedOn: '2026-06-09' };

  it('says what was paid, and uses the account it is given', () => {
    const summary = toPaymentSummary(quote, job, buildAccount({ holder: 'New' }), '2026-06-05');
    expect(summary).toMatchObject({
      ...{ date: '2026-06-05', payable: 1_000, received: 500, remaining: 500, overpaid: 0 },
      bank: { holder: 'New' },
      rows: [
        { due: { kind: 'acceptance' }, planned: 500, paid: { amount: 500, date: '2026-06-01' } },
        { planned: 500, paid: null },
      ],
    });
    expect(toPaymentSummary(quote, job, null, '2026-06-05').bank).toBeNull();
  });

  it('contains nothing internal', () => {
    const secret = {
      ...job,
      actuals: [{ itemId: 'x', time: null, extraCost: { amount: 888_42, currency: 'TRY' } }],
      unplanned: [{ id: 'u', label: 'geheim', time: null, cost: null }],
    } satisfies Job;
    const text = JSON.stringify(toPaymentSummary(quote, secret, null, '2026-06-05'));
    for (const word of ['77731', '88842', 'geheim', 'unitCost', '2026-06-09']) {
      expect(text).not.toContain(word);
    }
  });

  it('leaves the difference that is still open to the total', () => {
    const raised = quoteOf(1_100);
    const both = pay(quote, job, 'stage:b');
    const summary = toPaymentSummary(raised, both, null, '2026-06-05');
    expect(summary.rows).toHaveLength(2);
    expect(summary.remaining).toBe(100);
  });
});
