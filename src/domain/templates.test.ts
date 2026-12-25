import { describe, expect, it } from 'vitest';
import { computePricing } from './pricing';
import { languageSchema, quoteSchema } from './quote';
import { checkBeforeSending } from './send-check';
import { applyTemplate, TEMPLATE_IDS } from './templates';
import { buildQuote } from './testing/builders';

const cases = TEMPLATE_IDS.flatMap((id) =>
  languageSchema.options.map((language) => [id, language] as const),
);

describe('applyTemplate', () => {
  it.each(cases)('%s in %s is a valid quote with sample content everywhere', (id, language) => {
    const quote = applyTemplate(buildQuote({ language }), id, 1_000);
    expect(quoteSchema.safeParse(quote).error).toBeUndefined();

    const items = quote.sections.flatMap((section) => section.items);
    expect(items.every((item) => item.taxRateBps === 1_000 && item.quantityMilli > 0)).toBe(true);
    expect(items.some((item) => item.inclusion === 'optional')).toBe(true);
    expect(quote.schedule.milestones.length).toBeGreaterThan(1);
    expect(quote.terms).not.toBe('');
  });

  it.each(cases)('%s in %s has no prices and says so before sending', (id, language) => {
    const quote = applyTemplate(buildQuote({ language }), id, 2_000);
    const items = quote.sections.flatMap((section) => section.items);
    expect(computePricing(quote).payable).toBe(0);
    const { blockers, warnings } = checkBeforeSending(quote, quote.issueDate);
    expect(blockers).toEqual([]);
    expect(warnings).toContainEqual({
      kind: 'lines-without-price',
      itemTitles: items.map((item) => item.title),
    });
  });

  it('prefers the terms of the sender profile', () => {
    const quote = applyTemplate(buildQuote({ terms: 'Net 30' }), 'web', 2_000);
    expect(quote.terms).toBe('Net 30');
  });
});
