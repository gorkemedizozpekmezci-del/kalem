/**
 * What an approved quote brings in: what is agreed, what has been paid and what is left.
 *
 * Based on the latest APPROVED revision, because that is what the client owes. All amounts are what
 * the client pays: with tax and without what is withheld. A payment keeps the amount it was noted
 * with, whatever a later revision says.
 */
import { emptyJob, type Job, type Payment } from './job';
import { agreedRevision, groupFamilies, type QuoteFamily } from './lifecycle';
import { sum } from './money';
import { computePaymentPlan } from './payment-plan';
import { computePricing } from './pricing';
import type { Currency, PaymentStage, Quote } from './quote';
import { yearOf, type Period } from './statistics';

export interface PaymentRow {
  /** Stable while the page is open. */
  key: string;
  /**
   * `whole`: there is no payment plan. `difference`: still to pay after everything in the plan was
   * paid, because a revision has raised the total. `other`: paid, but not for a stage there is.
   */
  kind: 'stage' | 'whole' | 'difference' | 'other';
  stageId: string | null;
  /** 1-based, to name a stage without a label. */
  position: number;
  label: string;
  due: PaymentStage['due'] | null;
  /** What the quote asks for here. `null` where it asks for nothing in particular. */
  planned: number | null;
  /** What marking it as paid will note. 0 once there is nothing left to pay. */
  open: number;
  payment: Payment | null;
}

export interface Balance {
  currency: Currency;
  payable: number;
  received: number;
  /** Never negative. */
  remaining: number;
  /** What came in beyond the total, if a revision has lowered it. */
  overpaid: number;
  rows: PaymentRow[];
  /** Payments in another currency than the quote has by now. They are in no total. */
  hasForeignPayments: boolean;
}

export function computeBalance(quote: Quote, job: Job | null | undefined): Balance {
  const { currency, paymentStages } = quote;
  const { payable } = computePricing(quote);
  const payments = job?.payments ?? [];
  const unmatched = new Set(payments);
  const isCounted = (payment: Payment) => payment.received.currency === currency;
  const received = sum(payments.filter(isCounted).map((payment) => payment.received.amount));
  const remaining = Math.max(0, payable - received);

  /** Takes the payment out of those that still need a row. */
  const take = (stageId: string | null) => {
    const payment = payments.find(
      (candidate) =>
        unmatched.has(candidate) && candidate.stageId === stageId && isCounted(candidate),
    );
    if (payment) unmatched.delete(payment);
    return payment ?? null;
  };
  const plan = computePaymentPlan(paymentStages, payable);
  const planned =
    paymentStages.length === 0
      ? [
          {
            ...{ key: 'whole', kind: 'whole' as const, stageId: null, position: 1 },
            ...{ label: '', due: null, planned: payable, payment: take(null) },
          },
        ]
      : paymentStages.map(({ id, label, due }, index) => ({
          ...{ key: `stage:${id}`, kind: 'stage' as const, stageId: id, position: index + 1 },
          ...{ label, due, planned: plan.stages[index]?.amount ?? 0, payment: take(id) },
        }));

  // What was paid too much for one stage is no longer owed for the next one.
  let left = remaining;
  const rows: PaymentRow[] = planned.map((row) => {
    const open = row.payment ? 0 : Math.min(row.planned, left);
    left -= open;
    return { ...row, open };
  });
  const more = { stageId: null, position: 0, label: '', due: null, planned: null };
  for (const payment of unmatched) {
    rows.push({ ...more, key: `payment:${payment.id}`, kind: 'other', open: 0, payment });
  }
  if (left > 0 && rows.every((row) => row.payment !== null || row.open === 0)) {
    rows.push({ ...more, key: 'difference', kind: 'difference', open: left, payment: null });
  }
  return {
    currency,
    payable,
    received,
    remaining,
    overpaid: Math.max(0, received - payable),
    rows,
    hasForeignPayments: !payments.every(isCounted),
  };
}

interface PaymentStamp {
  /** For the payment. */
  id: string;
  now: string;
  /** The author's local date. */
  today: string;
}

/** Notes that a row was paid, today and in full. Fails when there is nothing to pay for it. */
export function markPaid(
  family: QuoteFamily,
  job: Job | null | undefined,
  rowKey: string,
  { id, now, today }: PaymentStamp,
): Job {
  const quote = agreedRevision(family);
  const row = quote && computeBalance(quote, job).rows.find(({ key }) => key === rowKey);
  if (!row || row.open === 0) throw new Error('There is nothing left to pay here');
  return addPayment(
    family.number,
    job,
    {
      id,
      stageId: row.stageId,
      received: { amount: row.open, currency: quote.currency },
      paidOn: today,
    },
    now,
  );
}

export function addPayment(
  number: string,
  job: Job | null | undefined,
  payment: Payment,
  now: string,
): Job {
  const known = job ?? emptyJob(number, now);
  if (known.payments.some(({ id }) => id === payment.id)) throw new Error('Already noted');
  return { ...known, payments: [...known.payments, payment], updatedAt: now };
}

export function changePaymentDate(job: Job, id: string, paidOn: string, now: string): Job {
  const payments = job.payments.map((payment) =>
    payment.id === id ? { ...payment, paidOn } : payment,
  );
  return { ...job, payments, updatedAt: now };
}

export const removePayment = (job: Job, id: string, now: string): Job => ({
  ...job,
  payments: job.payments.filter((payment) => payment.id !== id),
  updatedAt: now,
});

export interface Receivables {
  currency: Currency;
  /** How many quotes are behind it. */
  count: number;
  payable: number;
  received: number;
  remaining: number;
  overpaid: number;
}

/**
 * Per currency, over all quotes with an approved revision. One quote that was overpaid does not make
 * less of what others still owe, so `payable + overpaid = received + remaining`.
 */
export function computeReceivables(
  quotes: readonly Quote[],
  jobs: readonly Job[],
  period: Period,
): { currencies: Receivables[]; foreignCount: number } {
  const jobsByNumber = new Map(jobs.map((job) => [job.id, job]));
  const balances = groupFamilies(quotes).flatMap((family) => {
    const quote = agreedRevision(family);
    if (!quote || (period !== null && yearOf(quote) !== period)) return [];
    return [computeBalance(quote, jobsByNumber.get(family.number))];
  });
  return {
    currencies: [...Map.groupBy(balances, ({ currency }) => currency)]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, group]) => ({
        currency,
        count: group.length,
        payable: sum(group.map((balance) => balance.payable)),
        received: sum(group.map((balance) => balance.received)),
        remaining: sum(group.map((balance) => balance.remaining)),
        overpaid: sum(group.map((balance) => balance.overpaid)),
      })),
    foreignCount: balances.filter(({ hasForeignPayments }) => hasForeignPayments).length,
  };
}
