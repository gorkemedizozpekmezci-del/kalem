/**
 * The rows of the reports for a spreadsheet, apart from their wording. Quotes and payments follow
 * the same rules as the overview, so that both show the same totals.
 */
import type { Job } from './job';
import { agreedRevision, groupFamilies, type QuoteFamily } from './lifecycle';
import { computeBalance, type PaymentRow } from './payments';
import { computePricing, type Pricing } from './pricing';
import type { Currency, Quote } from './quote';
import { ownFamilies } from './samples';
import { computeScorecard, type Scorecard } from './scorecard';
import { countedRevision, outcomeOf, yearOf, type Outcome, type Period } from './statistics';

const byNumber = (a: { quote: Quote }, b: { quote: Quote }) =>
  a.quote.number.localeCompare(b.quote.number);
const byIssueDate = (a: { quote: Quote }, b: { quote: Quote }) =>
  a.quote.issueDate.localeCompare(b.quote.issueDate) || byNumber(a, b);
const isIn = (year: string, period: Period) => period === null || year === period;

const reported = (quotes: readonly Quote[]) => ownFamilies(groupFamilies(quotes));
const jobsByNumber = (jobs: readonly Job[]) => new Map(jobs.map((job) => [job.id, job]));

export interface QuoteReportRow {
  quote: Quote;
  outcome: Outcome;
  pricing: Pricing;
}

/** Every quote number once, by its latest revision that is not a draft. `null` for any outcome. */
export function quoteReport(
  quotes: readonly Quote[],
  { period, outcome, today }: { period: Period; outcome: Outcome | null; today: string },
): QuoteReportRow[] {
  return reported(quotes)
    .map(countedRevision)
    .filter((quote) => isIn(yearOf(quote), period))
    .map((quote) => ({ quote, outcome: outcomeOf(quote, today), pricing: computePricing(quote) }))
    .filter((row) => outcome === null || row.outcome === outcome)
    .sort(byIssueDate);
}

export interface LedgerRow {
  quote: Quote;
  /** `null` for what is left to pay. */
  payment: Pick<PaymentRow, 'kind' | 'position' | 'label'> | null;
  /** When it was paid, or the day on which this much was left. */
  date: string;
  currency: Currency;
  amount: number;
}

/**
 * What came in during the period, by date, and then what is left to pay today, whatever the period
 * is. A payment stays in the ledger when the approval was taken back: the money was received.
 */
export function ledgerReport(
  quotes: readonly Quote[],
  jobs: readonly Job[],
  { period, today }: { period: Period; today: string },
): LedgerRow[] {
  const known = jobsByNumber(jobs);
  const paid: LedgerRow[] = [];
  const left: LedgerRow[] = [];
  for (const family of reported(quotes)) {
    const agreed = agreedRevision(family);
    const quote = agreed ?? family.current;
    const balance = computeBalance(quote, known.get(family.number));
    for (const { payment, kind, position, label } of balance.rows) {
      if (!payment || !isIn(payment.paidOn.slice(0, 4), period)) continue;
      const { amount, currency } = payment.received;
      const row = { payment: { kind, position, label }, date: payment.paidOn, currency, amount };
      paid.push({ quote, ...row });
    }
    if (agreed && balance.remaining > 0) {
      const { currency, remaining: amount } = balance;
      left.push({ quote, payment: null, date: today, currency, amount });
    }
  }
  return [
    ...paid.sort((a, b) => a.date.localeCompare(b.date) || byNumber(a, b)),
    ...left.sort(byNumber),
  ];
}

export interface ProfitReportRow {
  quote: Quote;
  card: Scorecard;
  completedOn: string | null;
}

/** INTERNAL. Must not be called while costs are hidden. Every approved quote with its scorecard. */
export function profitReport(
  quotes: readonly Quote[],
  jobs: readonly Job[],
  { period, workdayMilli }: { period: Period; workdayMilli: number },
): ProfitReportRow[] {
  const known = jobsByNumber(jobs);
  const score = (family: QuoteFamily): ProfitReportRow[] => {
    const job = known.get(family.number);
    const quote = agreedRevision(family);
    const card = computeScorecard(family, job, workdayMilli);
    if (!quote || !card || !isIn(yearOf(quote), period)) return [];
    return [{ quote, card, completedOn: job?.completedOn ?? null }];
  };
  return reported(quotes).flatMap(score).sort(byIssueDate);
}

/** The years that any of the reports has something for, latest first. */
export function reportYears(quotes: readonly Quote[], jobs: readonly Job[]): string[] {
  const known = jobsByNumber(jobs);
  const years = reported(quotes).flatMap((family) => [
    yearOf(countedRevision(family)),
    ...[agreedRevision(family) ?? []].flat().map(yearOf),
    ...(known.get(family.number)?.payments ?? []).map(({ paidOn }) => paidOn.slice(0, 4)),
  ]);
  return [...new Set(years)].sort().reverse();
}
