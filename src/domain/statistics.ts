/**
 * The numbers of the overview. Every quote number counts once, by its latest revision that has left
 * the draft stage: a new draft does not undo what was sent or approved. Amounts exclude VAT and are
 * never added up across currencies.
 */
import { addCalendarDays, daysBetween } from './dates';
import { groupFamilies, isExpired, type QuoteFamily } from './lifecycle';
import { computeMargin, toProfit, type Profit } from './margin';
import { sum } from './money';
import { computePricing } from './pricing';
import type { Currency, Quote } from './quote';

/** Counted from today; the last day counts as well. */
export const EXPIRING_WITHIN_DAYS = 7;

export type Outcome = 'draft' | 'pending' | 'expired' | 'approved' | 'rejected';

export interface CurrencyTotals {
  currency: Currency;
  pending: { count: number; net: number };
  approved: { count: number; net: number };
}

export interface Overview {
  total: number;
  counts: Record<Outcome, number>;
  /** Quotes that have been sent before and are being revised. */
  withDraftRevision: number;
  /** `ratio` is for display only, and `null` as long as nothing was decided. */
  acceptance: { approved: number; decided: number; ratio: number | null };
  /** Only currencies with a pending or approved quote. */
  currencies: CurrencyTotals[];
}

export interface CurrencyProfit extends Profit {
  currency: Currency;
  count: number;
  /** Quotes in which a line has no cost. If there are any, the profit is overstated. */
  missingCosts: number;
}

/** The revision that a quote counts by. */
function countedRevision({ current, previous }: QuoteFamily): Quote {
  return [current, ...previous].find((quote) => quote.status !== 'draft') ?? current;
}

const yearOf = (quote: Quote) => quote.issueDate.slice(0, 4);

/** `null` stands for all years. */
export type Period = string | null;

function countedQuotes(quotes: readonly Quote[], period: Period) {
  return groupFamilies(quotes)
    .map((family) => ({ family, quote: countedRevision(family) }))
    .filter(({ quote }) => period === null || yearOf(quote) === period);
}

/** The years there is something to show for, latest first. */
export function periodsOf(quotes: readonly Quote[]): string[] {
  const years = countedQuotes(quotes, null).map(({ quote }) => yearOf(quote));
  return [...new Set(years)].sort().reverse();
}

function outcomeOf(quote: Quote, today: string): Outcome {
  if (quote.status !== 'sent') return quote.status;
  return isExpired(quote, today) ? 'expired' : 'pending';
}

/** Sorted by code, so that the order does not depend on what was edited last. */
function byCurrency(quotes: readonly Quote[]): [Currency, Quote[]][] {
  return [...Map.groupBy(quotes, (quote) => quote.currency)].sort(([a], [b]) => a.localeCompare(b));
}

export function computeOverview(
  quotes: readonly Quote[],
  { period, today }: { period: Period; today: string },
): Overview {
  const counted = countedQuotes(quotes, period).map(({ family, quote }) => ({
    quote,
    outcome: outcomeOf(quote, today),
    isBeingRevised: quote !== family.current,
  }));
  const having = (outcome: Outcome) =>
    counted.filter((entry) => entry.outcome === outcome).map(({ quote }) => quote);
  const [pending, approved] = [having('pending'), having('approved')];
  const rejected = having('rejected').length;
  const decided = approved.length + rejected;

  const total = (group: readonly Quote[], currency: Currency) => {
    const matching = group.filter((quote) => quote.currency === currency);
    return {
      count: matching.length,
      net: sum(matching.map((quote) => computePricing(quote).netTotal)),
    };
  };
  return {
    total: counted.length,
    counts: {
      draft: having('draft').length,
      pending: pending.length,
      expired: having('expired').length,
      approved: approved.length,
      rejected,
    },
    withDraftRevision: counted.filter((entry) => entry.isBeingRevised).length,
    acceptance: {
      approved: approved.length,
      decided,
      ratio: decided === 0 ? null : approved.length / decided,
    },
    currencies: byCurrency([...pending, ...approved]).map(([currency]) => ({
      currency,
      pending: total(pending, currency),
      approved: total(approved, currency),
    })),
  };
}

/** Pending quotes about to expire, most urgent first. In all periods: they need attention now. */
export function expiringSoon(
  quotes: readonly Quote[],
  today: string,
): { quote: Quote; daysLeft: number }[] {
  const end = addCalendarDays(today, EXPIRING_WITHIN_DAYS);
  return countedQuotes(quotes, null)
    .map(({ quote }) => quote)
    .filter((quote) => outcomeOf(quote, today) === 'pending' && quote.validUntil <= end)
    .map((quote) => ({ quote, daysLeft: daysBetween(today, quote.validUntil) }))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.quote.number.localeCompare(b.quote.number));
}

/**
 * INTERNAL. Apart from the overview, so that nothing has to be left out when margins are hidden: it
 * is not computed in the first place.
 */
export function computeApprovedProfit(quotes: readonly Quote[], period: Period): CurrencyProfit[] {
  const approved = countedQuotes(quotes, period)
    .map(({ quote }) => quote)
    .filter((quote) => quote.status === 'approved');
  return byCurrency(approved).map(([currency, group]) => {
    const margins = group.map((quote) => computeMargin(quote, computePricing(quote)));
    return {
      currency,
      count: group.length,
      missingCosts: margins.filter((margin) => margin.itemIdsMissingCost.length > 0).length,
      ...toProfit(
        sum(margins.map((margin) => margin.revenue)),
        sum(margins.map((margin) => margin.cost)),
      ),
    };
  });
}
