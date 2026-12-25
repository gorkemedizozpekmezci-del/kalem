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
import { mulDivRound, sum, zip } from './money';
import { QUANTITY_SCALE, type Discount, type LineItem, type Quote } from './quote';
import { computeTotals, discountAmount, type Totals } from './totals';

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

export interface Pricing extends Omit<Totals, 'discountedNets'> {
  /** Lines that count towards the total, in document order. */
  lines: CountedLine[];
  /** Optional lines that are offered but not selected. */
  optionalLines: PricedLine[];
  /** Sum of line nets per section, in document order. */
  sectionTotals: { sectionId: string; net: number }[];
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

export function computePricing(
  quote: Pick<Quote, 'sections' | 'discount' | 'withholding'>,
): Pricing {
  const items = quote.sections.flatMap((section) => section.items);
  const counted = items.filter(isCounted).map((item) => ({ item, priced: priceLine(item) }));

  const { discountedNets, ...totals } = computeTotals({
    lines: counted.map(({ item, priced }) => ({ net: priced.net, taxRateBps: item.taxRateBps })),
    discount: quote.discount,
    withholding: quote.withholding,
  });
  return {
    ...totals,
    lines: zip(counted, discountedNets).map(([{ item, priced }, revenue]) => ({
      ...priced,
      taxRateBps: item.taxRateBps,
      revenue,
    })),
    optionalLines: items.filter((item) => !isCounted(item)).map(priceLine),
    sectionTotals: quote.sections.map((section) => ({
      sectionId: section.id,
      net: sum(section.items.filter(isCounted).map((item) => priceLine(item).net)),
    })),
  };
}
