import { isValidIban } from './bank';
import { isInPackage } from './packages';
import { isCounted, isDiscountCapped, isQuoteDiscountCapped, priceLine } from './pricing';
import { FULL_RATE_BPS, type Quote } from './quote';

export type SendBlocker = 'no-lines' | 'empty-package' | 'line-without-package' | 'payment-plan';

export type SendWarning =
  | { kind: 'no-client' | 'no-title' | 'expired' | 'quote-discount-capped' | 'iban' }
  | { kind: 'line-discount-capped'; itemTitle: string }
  /** Packages with the very same lines, by their place. */
  | { kind: 'same-packages'; names: { position: number; name: string }[] }
  /** Includes optional lines: the client sees their price, too. */
  | { kind: 'lines-without-price'; itemTitles: string[] };

export type SendIssue = SendBlocker | SendWarning;

/** The parts of a quote, in the order in which the form shows them. */
export type QuotePart =
  'general' | 'client' | 'items' | 'schedule' | 'payment' | 'texts' | 'sender';

/** Where an issue can be put right. The discount of the quote belongs to its lines. */
export function partOf(issue: SendIssue): QuotePart {
  if (typeof issue === 'string') return issue === 'payment-plan' ? 'payment' : 'items';
  switch (issue.kind) {
    case 'no-client':
      return 'client';
    case 'no-title':
    case 'expired':
      return 'general';
    case 'iban':
      return 'payment';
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
  const tiers = quote.packages?.tiers ?? [];
  const contents = tiers.map(({ id }) => items.filter((item) => isInPackage(item, id)));

  const blockers: SendBlocker[] = [];
  if (!items.some(isCounted)) blockers.push('no-lines');
  else if (!contents.every((content) => content.some(isCounted))) blockers.push('empty-package');
  if (items.some((item) => item.packageIds?.length === 0)) blockers.push('line-without-package');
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
    if (isDiscountCapped(priceLine(item).gross, item.discount)) {
      warnings.push({ kind: 'line-discount-capped', itemTitle: item.title });
    }
  }
  const same = Map.groupBy(tiers.keys(), (index) =>
    JSON.stringify(contents[index]?.map(({ id }) => id)),
  );
  for (const positions of same.values()) {
    if (positions.length > 1) {
      warnings.push({
        kind: 'same-packages',
        names: positions.map((at) => ({ position: at + 1, name: tiers[at]?.name ?? '' })),
      });
    }
  }
  if (isQuoteDiscountCapped(quote)) warnings.push({ kind: 'quote-discount-capped' });
  if (quote.bank && !isValidIban(quote.bank.iban)) warnings.push({ kind: 'iban' });
  return { blockers, warnings };
}
