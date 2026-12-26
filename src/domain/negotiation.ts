/**
 * INTERNAL. What a lower price does to the profit, and which lines could be left out instead.
 * Results must never reach client-facing output.
 */
import { computeMargin, type Profit } from './margin';
import { computePricing, type Pricing } from './pricing';
import { FULL_RATE_BPS, type Discount, type Quote } from './quote';
import { computeTotals } from './totals';

/** The lowest margin an author can ask for has to leave some room for the cost. */
export const MAX_RED_LINE_BPS = 9_000;
export const DEFAULT_RED_LINE_BPS = 2_000;

/** What the author can give away: money, or parts of the work. */
export type Concession =
  { kind: 'discount'; discount: Discount | null } | { kind: 'scope'; itemIds: string[] };

/** The lines stay in the quote as options, so the client can still ask for them. */
export function applyConcession(quote: Quote, concession: Concession): Quote {
  if (concession.kind === 'discount') return { ...quote, discount: concession.discount };
  const ids = new Set(concession.itemIds);
  return {
    ...quote,
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) =>
        ids.has(item.id) ? { ...item, inclusion: 'optional' as const } : item,
      ),
    })),
  };
}

/** `loss` and `below` are certain; with costs missing, `ok` only means "as far as is known". */
export type Standing = 'loss' | 'below' | 'ok';

export interface Outcome {
  pricing: Pricing;
  profit: Profit;
  /** When not 0, the profit is overstated and the UI has to say so. */
  missingCosts: number;
  standing: Standing;
}

/** The lowest net total with this margin. In BigInt: the product can exceed safe integers. */
function lowestNet(cost: number, marginBps: number): number {
  const divisor = BigInt(FULL_RATE_BPS - marginBps);
  return Number((BigInt(cost) * BigInt(FULL_RATE_BPS) + divisor - 1n) / divisor);
}

export function evaluate(quote: Quote, redLineBps: number): Outcome {
  const pricing = computePricing(quote);
  const { itemIdsMissingCost, revenue, cost, profit, marginRatio } = computeMargin(quote, pricing);
  return {
    pricing,
    profit: { revenue, cost, profit, marginRatio },
    missingCosts: itemIdsMissingCost.length,
    standing: profit < 0 ? 'loss' : revenue < lowestNet(cost, redLineBps) ? 'below' : 'ok',
  };
}

/** The part of the subtotal that a discount takes away, in basis points. */
export function effectiveRate({ subtotal, quoteDiscount }: Pricing): number {
  return subtotal === 0 ? 0 : Math.round((quoteDiscount / subtotal) * FULL_RATE_BPS);
}

export interface DiscountLimit {
  amount: number;
  /** Rounded down, so that a discount of this rate does not go beyond the amount. */
  rateBps: number;
}

/**
 * The largest quote discount that still leaves this margin; 0 for breaking even. `null` when even
 * the full price does not. With costs missing, the real limit is lower.
 */
export function discountLimit(
  { pricing: { subtotal }, profit: { cost } }: Outcome,
  marginBps: number,
): DiscountLimit | null {
  const amount = subtotal - lowestNet(cost, marginBps);
  if (amount < 0 || subtotal === 0) return null;
  return {
    amount,
    rateBps: Number((BigInt(amount) * BigInt(FULL_RATE_BPS)) / BigInt(subtotal)),
  };
}

/** `payable` is with tax and withholding, `net` without. */
export type TargetBasis = 'payable' | 'net';

/** Rounding per tax rate can make neighbouring discounts swap places. */
const NEIGHBOURS = 4;

/**
 * The discount that brings the total closest to an amount the client named. Not every amount can
 * be reached exactly because tax is rounded, and none above the price without a discount.
 */
export function discountForTarget(
  quote: Quote,
  basis: TargetBasis,
  target: number,
): Discount | null {
  const { lines, subtotal } = computePricing(quote);
  const totalFor = (amount: number) => {
    if (basis === 'net') return subtotal - amount;
    const discount = { kind: 'amount', amount } as const;
    return computeTotals({ lines, discount, withholding: quote.withholding }).payable;
  };
  let low = 0;
  let high = subtotal;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (totalFor(middle) <= target) high = middle;
    else low = middle + 1;
  }
  let best = { amount: 0, distance: Infinity };
  const last = Math.min(subtotal, low + NEIGHBOURS);
  for (let amount = Math.max(0, low - NEIGHBOURS); amount <= last; amount++) {
    const distance = Math.abs(totalFor(amount) - target);
    if (distance < best.distance) best = { amount, distance };
  }
  return best.amount === 0 ? null : { kind: 'amount', amount: best.amount };
}

export interface ScopeSuggestion {
  itemIds: string[];
  outcome: Outcome;
}

const MAX_SUGGESTIONS = 3;
/** With more lines than this, combinations are made of the most expensive ones only. */
const MAX_CANDIDATES = 60;
/** Totals this close to each other are as good; then the simpler suggestion wins. */
const CLOSE_ENOUGH = 0.01;

/**
 * Up to three included lines to offer as options, so that the client pays about `targetPayable`
 * while the prices stay as they are. The discount the quote already has is kept. Sorted by how
 * close they come, then by how few lines they need, then by profit.
 */
export function suggestScopes(
  quote: Quote,
  targetPayable: number,
  redLineBps: number,
): ScopeSuggestion[] {
  const pricing = computePricing(quote);
  const { lines, payable, subtotal } = pricing;
  if (targetPayable >= payable) return [];
  const { discount, withholding } = quote;
  const items = new Map(quote.sections.flatMap((s) => s.items.map((item) => [item.id, item])));
  const taxOf = (line: { net: number; taxRateBps: number }) =>
    (line.net * line.taxRateBps) / FULL_RATE_BPS;
  const taxBeforeDiscount = lines.reduce((total, line) => total + taxOf(line), 0);
  const costs = new Map(
    computeMargin(quote, pricing).lines.map(({ itemId, result }) => [itemId, result?.cost ?? 0]),
  );
  const candidates = lines
    .filter(({ itemId, net }) => net > 0 && items.get(itemId)?.inclusion === 'included')
    .sort((a, b) => b.net - a.net)
    .slice(0, MAX_CANDIDATES)
    .map((line) => ({
      id: line.itemId,
      net: line.net,
      tax: taxOf(line),
      cost: costs.get(line.itemId) ?? 0,
    }));

  // There can be many combinations, so they are compared by estimates without exact rounding.
  // Only the best ones are then calculated properly.
  const step = Math.max(1, targetPayable * CLOSE_ENOUGH);
  interface Option {
    chosen: typeof candidates;
    rank: [closeness: number, lines: number, loss: number, distance: number];
  }
  let best: Option[] = [];
  const isBefore = (a: Option, b: Option) => {
    const index = a.rank.findIndex((value, i) => value !== b.rank[i]);
    return index >= 0 && (a.rank[index] ?? 0) < (b.rank[index] ?? 0);
  };
  const consider = (chosen: typeof candidates) => {
    let rest = subtotal;
    let tax = taxBeforeDiscount;
    let saved = 0;
    for (const line of chosen) {
      rest -= line.net;
      tax -= line.tax;
      saved += line.cost;
    }
    if (rest <= 0) return;
    const share = !discount
      ? 1
      : discount.kind === 'percent'
        ? 1 - discount.rateBps / FULL_RATE_BPS
        : Math.max(0, 1 - discount.amount / rest);
    const net = rest * share;
    const withheld = withholding.enabled ? (net * withholding.rateBps) / FULL_RATE_BPS : 0;
    const distance = Math.abs(net + tax * share - withheld - targetPayable);
    // It has to bring the total closer than leaving everything as it is.
    if (distance >= payable - targetPayable) return;
    const closeness = Math.floor(distance / step);
    // Nearly all combinations end here.
    const worst = best[MAX_SUGGESTIONS - 1];
    if (worst && closeness > worst.rank[0]) return;
    const rank: Option['rank'] = [closeness, chosen.length, -(net + saved), distance];
    const option = { chosen, rank };
    const place = best.findIndex((other) => isBefore(option, other));
    if (place >= 0) best = best.toSpliced(place, 0, option).slice(0, MAX_SUGGESTIONS);
    else if (best.length < MAX_SUGGESTIONS) best.push(option);
  };
  candidates.forEach((first, i) => {
    consider([first]);
    candidates.slice(i + 1).forEach((second, j) => {
      consider([first, second]);
      for (const third of candidates.slice(i + j + 2)) consider([first, second, third]);
    });
  });

  const order = new Map(lines.map(({ itemId }, index) => [itemId, index]));
  return best.map(({ chosen }) => {
    const itemIds = chosen
      .map(({ id }) => id)
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    const reduced = applyConcession(quote, { kind: 'scope', itemIds });
    return { itemIds, outcome: evaluate(reduced, redLineBps) };
  });
}
