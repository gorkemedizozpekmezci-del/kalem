/**
 * Pricing pipeline:
 *
 *   line gross     = unit price x quantity
 *   line net       = line gross - line discount
 *   subtotal       = sum of line nets (included and selected optional lines)
 *   net total      = subtotal - quote discount
 *   tax            = per rate, on the discounted base
 *   withholding    = on the net total, tax excluded
 *   payable        = net total + tax - withholding
 *
 * The quote discount is spread over the lines in proportion to their net, so every tax rate
 * gets its fair share of it. Tax is rounded once per rate, not per line.
 */
import { allocate, mulDivRound, sum, zip } from './money';
import { FULL_RATE_BPS, QUANTITY_SCALE, type Discount, type LineItem, type Quote } from './quote';

export interface PricedLine {
  itemId: string;
  gross: number;
  discount: number;
  /** After the line discount, before the quote discount. This is what the client sees. */
  net: number;
}

export interface CountedLine extends PricedLine {
  taxRateBps: number;
  /** After this line's share of the quote discount: the revenue the line really brings. */
  revenue: number;
}

export interface TaxLine {
  rateBps: number;
  base: number;
  amount: number;
}

export interface Pricing {
  /** Lines that count towards the total, in document order. */
  lines: CountedLine[];
  /** Optional lines that are offered but not selected. */
  optionalLines: PricedLine[];
  /** Sum of line nets per section, in document order. */
  sectionTotals: { sectionId: string; net: number }[];
  subtotal: number;
  quoteDiscount: number;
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

/** True when a fixed discount exceeds its base; the editor uses this to warn the author. */
export function isDiscountCapped(base: number, discount: Discount | null): boolean {
  return discount?.kind === 'amount' && discount.amount > base;
}

export function isCounted(item: LineItem): boolean {
  return item.inclusion !== 'optional';
}

function priceLine(item: LineItem): PricedLine {
  const gross = mulDivRound(item.unitPrice, item.quantityMilli, QUANTITY_SCALE);
  const discount = discountAmount(gross, item.discount);
  return { itemId: item.id, gross, discount, net: gross - discount };
}

function computeTaxes(lines: readonly CountedLine[]): TaxLine[] {
  const baseByRate = new Map<number, number>();
  for (const line of lines) {
    baseByRate.set(line.taxRateBps, (baseByRate.get(line.taxRateBps) ?? 0) + line.revenue);
  }
  return [...baseByRate]
    .toSorted(([a], [b]) => a - b)
    .map(([rateBps, base]) => ({
      rateBps,
      base,
      amount: mulDivRound(base, rateBps, FULL_RATE_BPS),
    }));
}

export function computePricing(
  quote: Pick<Quote, 'sections' | 'discount' | 'withholding'>,
): Pricing {
  const items = quote.sections.flatMap((section) => section.items);
  const counted = items.filter(isCounted).map((item) => ({ item, priced: priceLine(item) }));

  const subtotal = sum(counted.map(({ priced }) => priced.net));
  const quoteDiscount = discountAmount(subtotal, quote.discount);
  const discountShares = allocate(
    quoteDiscount,
    counted.map(({ priced }) => priced.net),
  );
  const lines = zip(counted, discountShares).map(([{ item, priced }, discountShare]) => ({
    ...priced,
    taxRateBps: item.taxRateBps,
    revenue: priced.net - discountShare,
  }));

  const netTotal = subtotal - quoteDiscount;
  const taxes = computeTaxes(lines);
  const taxTotal = sum(taxes.map((tax) => tax.amount));
  const grandTotal = netTotal + taxTotal;
  const withholding = quote.withholding.enabled
    ? mulDivRound(netTotal, quote.withholding.rateBps, FULL_RATE_BPS)
    : 0;

  return {
    lines,
    optionalLines: items.filter((item) => !isCounted(item)).map(priceLine),
    sectionTotals: quote.sections.map((section) => ({
      sectionId: section.id,
      net: sum(section.items.filter(isCounted).map((item) => priceLine(item).net)),
    })),
    subtotal,
    quoteDiscount,
    netTotal,
    taxes,
    taxTotal,
    grandTotal,
    withholding,
    payable: grandTotal - withholding,
  };
}
