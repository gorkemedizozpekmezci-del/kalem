/**
 * From line amounts to the amount payable. Shared by the app and the file that clients open, so it
 * must not load anything but plain arithmetic; the steps are described in `pricing.ts`.
 */
import { allocate, mulDivRound, sum, zip } from './money';
import type { Discount } from './quote';
import { FULL_RATE_BPS } from './units';

export interface TotalsInput {
  /**
   * The lines that count, after their own discounts. In document order: it decides which line gets
   * the odd minor unit when the quote discount is spread.
   */
  lines: readonly { net: number; taxRateBps: number }[];
  discount: Discount | null;
  withholding: { enabled: boolean; rateBps: number };
}

export interface TaxLine {
  rateBps: number;
  base: number;
  amount: number;
}

export interface Totals {
  subtotal: number;
  quoteDiscount: number;
  /** Per line, after its share of the quote discount. */
  discountedNets: number[];
  netTotal: number;
  /** Ascending by rate. */
  taxes: TaxLine[];
  taxTotal: number;
  grandTotal: number;
  withholding: number;
  payable: number;
}

/** A fixed discount larger than its base is capped, so totals never go negative. */
export function discountAmount(base: number, discount: Discount | null): number {
  if (!discount) return 0;
  return discount.kind === 'percent'
    ? mulDivRound(base, discount.rateBps, FULL_RATE_BPS)
    : Math.min(discount.amount, base);
}

export function computeTotals({ lines, discount, withholding: rule }: TotalsInput): Totals {
  const nets = lines.map((line) => line.net);
  const subtotal = sum(nets);
  const quoteDiscount = discountAmount(subtotal, discount);
  const discountedNets = zip(nets, allocate(quoteDiscount, nets)).map(
    ([net, share]) => net - share,
  );

  const baseByRate = new Map<number, number>();
  for (const [{ taxRateBps }, net] of zip(lines, discountedNets)) {
    baseByRate.set(taxRateBps, (baseByRate.get(taxRateBps) ?? 0) + net);
  }
  const taxes = [...baseByRate]
    .sort(([a], [b]) => a - b)
    .map(([rateBps, base]) => ({
      rateBps,
      base,
      amount: mulDivRound(base, rateBps, FULL_RATE_BPS),
    }));

  const netTotal = subtotal - quoteDiscount;
  const taxTotal = sum(taxes.map((tax) => tax.amount));
  const grandTotal = netTotal + taxTotal;
  const withholding = rule.enabled ? mulDivRound(netTotal, rule.rateBps, FULL_RATE_BPS) : 0;
  return {
    subtotal,
    quoteDiscount,
    discountedNets,
    netTotal,
    taxes,
    taxTotal,
    grandTotal,
    withholding,
    payable: grandTotal - withholding,
  };
}
