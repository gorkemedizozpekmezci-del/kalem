/** INTERNAL profitability analysis. Results must never reach client-facing output. */
import { mulDivRound, sum } from './money';
import type { Pricing } from './pricing';
import { QUANTITY_SCALE, type Quote } from './quote';

export interface Profit {
  revenue: number;
  cost: number;
  profit: number;
  /** Profit / revenue, for display only. `null` when there is no revenue. */
  marginRatio: number | null;
}

export interface MarginAnalysis extends Profit {
  /** Lines without a cost have `null` here and count as zero cost in the totals. */
  lines: { itemId: string; result: Profit | null }[];
  /** When not empty, the total profit is overstated and the UI has to say so. */
  itemIdsMissingCost: string[];
}

export function toProfit(revenue: number, cost: number): Profit {
  const profit = revenue - cost;
  return { revenue, cost, profit, marginRatio: revenue === 0 ? null : profit / revenue };
}

/**
 * How much of the revenue the cost uses up, from 0 to 1, to draw it. A cost above the revenue fills
 * everything. `null` when there is nothing to compare.
 */
export function costShare({ revenue, cost }: Profit): number | null {
  if (revenue === 0 && cost === 0) return null;
  return cost >= revenue ? 1 : cost / revenue;
}

/** Revenue excludes tax and ignores withholding, which is a prepaid tax rather than a cost. */
export function computeMargin(quote: Pick<Quote, 'sections'>, pricing: Pricing): MarginAnalysis {
  const items = new Map(
    quote.sections.flatMap((section) => section.items.map((item) => [item.id, item] as const)),
  );

  const lines = pricing.lines.map((line) => {
    const item = items.get(line.itemId);
    const result =
      item === undefined || item.unitCost === null
        ? null
        : toProfit(line.revenue, mulDivRound(item.unitCost, item.quantityMilli, QUANTITY_SCALE));
    return { itemId: line.itemId, result };
  });

  return {
    ...toProfit(pricing.netTotal, sum(lines.map((line) => line.result?.cost ?? 0))),
    lines,
    itemIdsMissingCost: lines.filter((line) => line.result === null).map((line) => line.itemId),
  };
}
