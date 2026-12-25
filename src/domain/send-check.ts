import { computePricing, isCounted, isDiscountCapped } from './pricing';
import { FULL_RATE_BPS, type Quote } from './quote';

export type SendBlocker = 'no-lines' | 'payment-plan';

export type SendWarning =
  | { kind: 'no-client' | 'no-title' | 'expired' | 'quote-discount-capped' }
  | { kind: 'line-discount-capped'; itemTitle: string }
  /** Includes optional lines: the client sees their price, too. */
  | { kind: 'lines-without-price'; itemTitles: string[] };

export type SendIssue = SendBlocker | SendWarning;

/** The parts of a quote, in the order in which the form shows them. */
export type QuotePart =
  'general' | 'client' | 'items' | 'schedule' | 'payment' | 'texts' | 'sender';

/** Where an issue can be put right. The discount of the quote belongs to its lines. */
export function partOf(issue: SendIssue): QuotePart {
  if (issue === 'payment-plan') return 'payment';
  if (issue === 'no-lines') return 'items';
  switch (issue.kind) {
    case 'no-client':
      return 'client';
    case 'no-title':
    case 'expired':
      return 'general';
    default:
      return 'items';
  }
}

export interface SendCheck {
  /** Reasons why the quote cannot be sent. */
  blockers: SendBlocker[];
  /** Things worth a second look that do not stop the author. */
  warnings: SendWarning[];
}

export function checkBeforeSending(quote: Quote, today: string): SendCheck {
  const items = quote.sections.flatMap((section) => section.items);
  const pricing = computePricing(quote);
  const grossById = new Map(
    [...pricing.lines, ...pricing.optionalLines].map((line) => [line.itemId, line.gross]),
  );

  const blockers: SendBlocker[] = [];
  if (!items.some(isCounted)) blockers.push('no-lines');
  // No stages at all is fine: the quote is then simply paid in one go.
  const shares = quote.paymentStages.map((stage) => stage.shareBps);
  const assigned = shares.reduce((total, share) => total + share, 0);
  if (shares.length > 0 && (assigned !== FULL_RATE_BPS || shares.includes(0))) {
    blockers.push('payment-plan');
  }

  const warnings: SendWarning[] = [];
  if (!quote.client.name.trim() && !quote.client.company.trim()) {
    warnings.push({ kind: 'no-client' });
  }
  if (!quote.title.trim()) warnings.push({ kind: 'no-title' });
  if (quote.validUntil < today) warnings.push({ kind: 'expired' });
  const unpriced = items.filter((item) => item.unitPrice === 0);
  if (unpriced.length > 0) {
    warnings.push({
      kind: 'lines-without-price',
      itemTitles: unpriced.map((item) => item.title),
    });
  }
  for (const item of items) {
    if (isDiscountCapped(grossById.get(item.id) ?? 0, item.discount)) {
      warnings.push({ kind: 'line-discount-capped', itemTitle: item.title });
    }
  }
  if (isDiscountCapped(pricing.subtotal, quote.discount)) {
    warnings.push({ kind: 'quote-discount-capped' });
  }
  return { blockers, warnings };
}
