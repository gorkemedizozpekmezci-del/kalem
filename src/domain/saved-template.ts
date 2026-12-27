/** Turns quotes into the author's own templates, and those into new quotes. */
import { addCalendarDays, daysBetween } from './dates';
import { MAX_DAYS_AFTER_ISSUE, type SavedTemplate } from './library';
import type { Discount, Quote } from './quote';
import { computePricing } from './pricing';
import { foldForSearch } from './search';

/** What is saved; the rest is bookkeeping. */
export type TemplateValues = Omit<SavedTemplate, 'id' | 'updatedAt'>;

interface TemplateOptions {
  name: string;
  /** Without prices, costs and fixed discounts go, too: they mean nothing without the price. */
  keepPrices: boolean;
}

/** Kept within what a template may contain, so that a mistyped year does not prevent saving. */
const daysAfterIssue = (issueDate: string, date: string) =>
  Math.min(MAX_DAYS_AFTER_ISSUE, Math.max(0, daysBetween(issueDate, date)));

/**
 * Every field is copied by name, so that nothing about the client, the sender or this one quote
 * gets into a template by accident. Texts are taken over as they are.
 */
export function toTemplate(quote: Quote, { name, keepPrices }: TemplateOptions): TemplateValues {
  const keepDiscount = (discount: Discount | null) =>
    keepPrices || discount?.kind === 'percent' ? discount : null;
  return {
    name: name.trim(),
    title: quote.title,
    language: quote.language,
    currency: quote.currency,
    design: quote.brand.design,
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => ({
        ...item,
        unitPrice: keepPrices ? item.unitPrice : 0,
        unitCost: keepPrices ? item.unitCost : null,
        discount: keepDiscount(item.discount),
      })),
    })),
    packages: quote.packages && {
      tiers: quote.packages.tiers.map(({ id, name: tier, description }) => {
        return { id, name: tier, description };
      }),
      recommendedId: quote.packages.recommendedId,
      defaultId: quote.packages.defaultId,
    },
    discount: keepDiscount(quote.discount),
    withholding: quote.withholding,
    paymentStages: quote.paymentStages.map(({ due, ...stage }) => ({
      ...stage,
      due:
        due.kind === 'date'
          ? { kind: 'after-issue', days: daysAfterIssue(quote.issueDate, due.date) }
          : due,
    })),
    schedule: {
      skipWeekends: quote.schedule.skipWeekends,
      milestones: quote.schedule.milestones,
    },
    notes: quote.notes,
    terms: quote.terms,
    showSignatureBlock: quote.showSignatureBlock,
  };
}

/** Fills a new draft. Client, sender, logo, number and dates stay those of the draft. */
export function applySavedTemplate(quote: Quote, template: SavedTemplate): Quote {
  return {
    ...quote,
    title: template.title,
    language: template.language,
    currency: template.currency,
    brand: { ...quote.brand, design: template.design },
    sections: template.sections,
    packages: template.packages,
    discount: template.discount,
    withholding: template.withholding,
    paymentStages: template.paymentStages.map(({ due, ...stage }) => ({
      ...stage,
      due:
        due.kind === 'after-issue'
          ? { kind: 'date', date: addCalendarDays(quote.issueDate, due.days) }
          : due,
    })),
    schedule: { ...template.schedule, startDate: null },
    notes: template.notes,
    // A template without terms must not remove those of the sender profile.
    terms: template.terms.trim() === '' ? quote.terms : template.terms,
    showSignatureBlock: template.showSignatureBlock,
  };
}

/** The net total, or `null` if the template has no prices at all. Optional lines may have some. */
export function templateAmount(template: SavedTemplate): number | null {
  const items = template.sections.flatMap((section) => section.items);
  return items.some((item) => item.unitPrice > 0)
    ? computePricing({ ...template, acceptedPackageId: null }).netTotal
    : null;
}

export function findTemplateByName(
  templates: readonly SavedTemplate[],
  name: string,
): SavedTemplate | undefined {
  const wanted = foldForSearch(name.trim());
  return wanted === ''
    ? undefined
    : templates.find((template) => foldForSearch(template.name.trim()) === wanted);
}
