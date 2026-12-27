/**
 * INTERNAL. Estimate against reality: what a job took and left compared to its quote, and what the
 * finished jobs say about the estimates. Results must never reach client-facing output.
 *
 * Based on the latest APPROVED revision and the package in it, like the payments. Hours are in
 * thousandths; a day is as long as the author says.
 */
import type { Actual, Job, WorkTime } from './job';
import { agreedRevision, groupFamilies, type QuoteFamily } from './lifecycle';
import { computeMargin, toProfit, type Profit } from './margin';
import { mulDivRound, sum } from './money';
import { computePricing } from './pricing';
import { isSample } from './samples';
import {
  FULL_RATE_BPS,
  MAX_LINE_AMOUNT,
  QUANTITY_SCALE,
  type Currency,
  type LineItem,
  type Quote,
} from './quote';

export interface ScoredLine {
  itemId: string;
  title: string;
  unit: LineItem['unit'];
  quantityMilli: number;
  /** `false`: work was noted for it, but the client did not take it, or it was removed later. */
  isAgreed: boolean;
  /** `null` for a fixed price, which says nothing about time. */
  estimatedMilli: number | null;
  time: WorkTime | null;
  /** Of the noted time. `null` when none was noted. */
  spentMilli: number | null;
  extraCost: Actual['extraCost'];
}

export interface Scorecard {
  currency: Currency;
  lines: ScoredLine[];
  /** Whether there is anything to compare the estimate with. */
  hasActuals: boolean;
  /** Lines priced by time, as far as their time was noted. `null` when there are none. */
  time: Deviation | null;
  /** All noted hours, also those for fixed prices and for work that was not planned. */
  spentMilli: number;
  unplannedMilli: number;
  estimate: Profit;
  /** Where no time was noted, the estimated cost stands in. */
  actual: Profit;
  /** As long as there are any, the hours are incomplete and there are no amounts per hour. */
  itemIdsMissingTime: string[];
  /** If there are any, both profits are overstated. */
  itemIdsMissingCost: string[];
  /**
   * Costs in another currency than the quote has by now: expenses, or work for a line that was
   * removed together with the old currency. They are in no total.
   */
  hasForeignCosts: boolean;
  /** Before tax. `null` while hours are missing, or when there are none. */
  perHour: { revenue: number; profit: number } | null;
  /** Whether the job says something about the estimates once it is completed. */
  basis: 'complete' | 'missing-time' | 'no-time-lines';
}

export interface Deviation {
  estimated: number;
  actual: number;
  bps: number | null;
}

/**
 * How far off the estimate was, for display only. `null` when there was nothing to be off from.
 * Adding 0 turns -0 into 0, which would be shown with a minus sign.
 */
export const deviationBps = (estimated: number, actual: number): number | null =>
  estimated <= 0 ? null : Math.round(((actual - estimated) / estimated) * FULL_RATE_BPS) + 0;

const toHours = ({ quantityMilli, unit }: WorkTime, workdayMilli: number) =>
  unit === 'hour' ? quantityMilli : mulDivRound(quantityMilli, workdayMilli, QUANTITY_SCALE);

/** No more than a line may cost at all, so that a mistyped time cannot leave the safe range. */
function costOf(rate: number, quantity: number, scale: number): number {
  return (rate * quantity) / scale > MAX_LINE_AMOUNT
    ? MAX_LINE_AMOUNT
    : mulDivRound(rate, quantity, scale);
}

/** What the noted time costs at the cost per hour or day in the quote. */
function costOfTime(item: LineItem, time: WorkTime, workdayMilli: number): number {
  if (item.unitCost === null || item.unit === 'fixed') return 0;
  if (item.unit === time.unit) return costOf(item.unitCost, time.quantityMilli, QUANTITY_SCALE);
  const scale = item.unit === 'day' ? workdayMilli : QUANTITY_SCALE;
  return costOf(item.unitCost, toHours(time, workdayMilli), scale);
}

/** `null` while nothing is agreed. */
export function computeScorecard(
  family: QuoteFamily,
  job: Job | null | undefined,
  workdayMilli: number,
): Scorecard | null {
  const quote = agreedRevision(family);
  if (!quote) return null;
  const pricing = computePricing(quote);
  const margin = computeMargin(quote, pricing);
  const estimatedCosts = new Map(margin.lines.map(({ itemId, result }) => [itemId, result?.cost]));
  const noted = new Map((job?.actuals ?? []).map((actual) => [actual.itemId, actual]));
  const unplanned = job?.unplanned ?? [];

  const items = itemsOf([quote]);
  // Lines keep their id in a revision, so the title is still known after they were removed.
  const allItems = itemsOf([family.current, ...family.previous]);
  const agreedIds = new Set(pricing.lines.map(({ itemId }) => itemId));
  const describe = (itemId: string) => {
    const known = items.get(itemId) ?? allItems.get(itemId);
    const item = known?.item;
    const { time = null, extraCost = null } = noted.get(itemId) ?? {};
    const isAgreed = agreedIds.has(itemId);
    const { title = '', unit = 'fixed', quantityMilli = 0 } = item ?? {};
    const line: ScoredLine = {
      ...{ itemId, title, unit, quantityMilli, isAgreed, time, extraCost },
      estimatedMilli:
        isAgreed && unit !== 'fixed' ? toHours({ quantityMilli, unit }, workdayMilli) : null,
      spentMilli: time && toHours(time, workdayMilli),
    };
    return { line, item, costCurrency: known?.currency ?? quote.currency };
  };
  const entries = [
    ...pricing.lines.map(({ itemId }) => itemId),
    ...[...noted.keys()].filter((itemId) => !agreedIds.has(itemId)),
  ].map(describe);
  const lines = entries.map(({ line }) => line);

  const expenses = [
    ...lines.map(({ extraCost }) => extraCost),
    ...unplanned.map(({ cost }) => cost),
  ].filter((cost) => cost !== null);
  const isCounted = ({ currency }: { currency: Currency }) => currency === quote.currency;
  const workCosts = entries.map(({ line, item, costCurrency: currency }) => {
    const estimated = estimatedCosts.get(line.itemId) ?? 0;
    // A fixed cost is due however long the work took.
    if (!item || !line.time || (line.isAgreed && item.unit === 'fixed')) {
      return { amount: estimated, currency };
    }
    return { amount: costOfTime(item, line.time, workdayMilli), currency };
  });
  const costs = [...workCosts, ...expenses];
  const actual = toProfit(
    pricing.netTotal,
    sum(costs.filter(isCounted).map(({ amount }) => amount)),
  );

  const unplannedMilli = sum(unplanned.map(({ time }) => (time ? toHours(time, workdayMilli) : 0)));
  const spentMilli = sum(lines.map((line) => line.spentMilli ?? 0)) + unplannedMilli;
  const agreed = lines.filter(({ isAgreed }) => isAgreed);
  const itemIdsMissingTime = agreed.filter(({ time }) => !time).map(({ itemId }) => itemId);
  const timed = agreed.filter(({ unit }) => unit !== 'fixed');
  const compared = timed.filter(({ time }) => time !== null);
  const estimated = sum(compared.map(({ estimatedMilli }) => estimatedMilli ?? 0));
  const spent = sum(compared.map((line) => line.spentMilli ?? 0));
  const perHour = (amount: number) => Math.round((amount * QUANTITY_SCALE) / spentMilli);

  return {
    currency: quote.currency,
    lines,
    hasActuals:
      noted.size > 0 || unplanned.some(({ time, cost }) => time !== null || cost !== null),
    time:
      compared.length === 0
        ? null
        : { estimated, actual: spent, bps: deviationBps(estimated, spent) },
    spentMilli,
    unplannedMilli,
    estimate: toProfit(margin.revenue, margin.cost),
    actual,
    itemIdsMissingTime,
    itemIdsMissingCost: margin.itemIdsMissingCost,
    hasForeignCosts: !costs.every((cost) => cost.amount === 0 || isCounted(cost)),
    perHour:
      itemIdsMissingTime.length > 0 || spentMilli === 0
        ? null
        : { revenue: perHour(actual.revenue), profit: perHour(actual.profit) },
    basis:
      sum(timed.map(({ estimatedMilli }) => estimatedMilli ?? 0)) === 0
        ? 'no-time-lines'
        : compared.length < timed.length
          ? 'missing-time'
          : 'complete',
  };
}

/** With the currency of their revision, which is the one of their costs. */
const itemsOf = (quotes: readonly Quote[]) =>
  // The first one wins, so the newest revision decides.
  new Map(
    [...quotes]
      .reverse()
      .flatMap(({ sections, currency }) =>
        sections.flatMap(({ items }) => items.map((item) => ({ item, currency }))),
      )
      .map((entry) => [entry.item.id, entry]),
  );

/** Fewer jobs say more about those jobs than about the estimates. */
export const MIN_JOBS = 5;
const MAX_JOBS = 10;
/** Less than this is not worth mentioning. */
const NOTABLE_BPS = 1_000;

export interface CalibrationJob {
  number: string;
  title: string;
  completedOn: string;
  bps: number;
}

export interface Calibration {
  /** The latest completed jobs with a noted time for every line priced by time, newest first. */
  jobs: CalibrationJob[];
  /** `null` until there are enough jobs. Positive: the work took longer than estimated. */
  medianBps: number | null;
  /** Only then is it worth a remark in a new quote. */
  isNotable: boolean;
}

export function computeCalibration(
  quotes: readonly Quote[],
  jobs: readonly Job[],
  workdayMilli: number,
): Calibration {
  const completed = new Map(
    jobs.flatMap((job) => (job.completedOn === null ? [] : [[job.id, job] as const])),
  );
  const families = groupFamilies(quotes.filter(({ number }) => completed.has(number)));
  const own = families.filter(({ current }) => !isSample(current));
  // Samples only show what this looks like. They never count among the work of the author.
  const counted = (own.length > 0 ? own : families)
    .flatMap((family): CalibrationJob[] => {
      const job = completed.get(family.number);
      const card = computeScorecard(family, job, workdayMilli);
      if (!job?.completedOn || card?.basis !== 'complete' || card.time?.bps == null) return [];
      const title = agreedRevision(family)?.title ?? '';
      const { number } = family;
      return [{ number, title, completedOn: job.completedOn, bps: card.time.bps }];
    })
    .sort((a, b) => b.completedOn.localeCompare(a.completedOn) || b.number.localeCompare(a.number))
    .slice(0, MAX_JOBS);
  const medianBps = counted.length < MIN_JOBS ? null : median(counted.map(({ bps }) => bps));
  return {
    jobs: counted,
    medianBps,
    isNotable: medianBps !== null && Math.abs(medianBps) >= NOTABLE_BPS,
  };
}

/** Unlike the average, one job that went completely wrong does not change it much. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  const middle = sorted.slice(Math.ceil(half) - 1, Math.floor(half) + 1);
  return Math.round(sum(middle) / middle.length);
}
