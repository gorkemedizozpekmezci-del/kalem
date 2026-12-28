import type { Quote } from './quote';

/** The parts of a quote that most quotes can do without. */
export type OptionalPart = 'packages' | 'discountTax' | 'schedule' | 'payment' | 'texts';

/** Which of them hold something. The others leave no trace in the document. */
export function filledOptionalParts(quote: Quote): Record<OptionalPart, boolean> {
  return {
    packages: quote.packages !== null,
    discountTax: quote.discount !== null || quote.withholding.enabled,
    schedule: quote.schedule.startDate !== null || quote.schedule.milestones.length > 0,
    payment: quote.paymentStages.length > 0 || quote.bank !== null,
    // The signature block is a setting, not content: new quotes have it switched on.
    texts:
      quote.notes.trim() !== '' || quote.terms.trim() !== '' || quote.signatureDataUrl !== null,
  };
}
