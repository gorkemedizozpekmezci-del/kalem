/**
 * Structural edits of a draft. All functions are pure; an edit that is not possible returns the
 * very same quote, which callers can use to disable the control.
 */
import { FULL_RATE_BPS, LIMITS, type LineItem, type PaymentStage, type Quote } from './quote';
import type { CatalogItem } from './library';
import type { Milestone, Section } from './quote';
import { filledParts, type SenderProfile } from './profile';

export type Direction = -1 | 1;

export function moveWithin<T extends { id: string }>(
  list: T[],
  id: string,
  direction: Direction,
): T[] {
  const from = list.findIndex((entry) => entry.id === id);
  const entry = list[from];
  const to = from + direction;
  return entry === undefined || to < 0 || to >= list.length
    ? list
    : list.toSpliced(from, 1).toSpliced(to, 0, entry);
}

const patchById = <T extends { id: string }>(list: T[], id: string, patch: Partial<T>): T[] =>
  list.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry));

const removeById = <T extends { id: string }>(list: T[], id: string): T[] =>
  list.filter((entry) => entry.id !== id);

// Sections and lines

export function addSection(quote: Quote, id: string): Quote {
  if (quote.sections.length >= LIMITS.sections) return quote;
  return { ...quote, sections: [...quote.sections, { id, title: '', items: [] }] };
}

export function updateSection(quote: Quote, id: string, patch: Partial<Section>): Quote {
  return { ...quote, sections: patchById(quote.sections, id, patch) };
}

export function removeSection(quote: Quote, id: string): Quote {
  return { ...quote, sections: removeById(quote.sections, id) };
}

export function moveSection(quote: Quote, id: string, direction: Direction): Quote {
  const sections = moveWithin(quote.sections, id, direction);
  return sections === quote.sections ? quote : { ...quote, sections };
}

/** A new line takes over the tax rate of the line above it, which is nearly always right. */
export function addItem(
  quote: Quote,
  sectionId: string,
  id: string,
  defaultTaxRateBps: number,
): Quote {
  const section = quote.sections.find((candidate) => candidate.id === sectionId);
  if (!section || section.items.length >= LIMITS.itemsPerSection) return quote;
  const previous = section.items.at(-1) ?? quote.sections.flatMap(({ items }) => items).at(-1);
  const item: LineItem = {
    id,
    title: '',
    description: '',
    unit: previous?.unit ?? 'hour',
    quantityMilli: 1_000,
    unitPrice: 0,
    taxRateBps: previous?.taxRateBps ?? defaultTaxRateBps,
    discount: null,
    inclusion: 'included',
    unitCost: null,
  };
  return updateSection(quote, sectionId, { items: [...section.items, item] });
}

/**
 * Adds a copy of a catalog item. Amounts in another currency are left out rather than converted or
 * misread; the send check then points out the missing price.
 */
export function addCatalogItem(
  quote: Quote,
  sectionId: string,
  id: string,
  entry: CatalogItem,
): Quote {
  const section = quote.sections.find((candidate) => candidate.id === sectionId);
  if (!section || section.items.length >= LIMITS.itemsPerSection) return quote;
  const isSameCurrency = entry.currency === quote.currency;
  const item: LineItem = {
    id,
    title: entry.title,
    description: entry.description,
    unit: entry.unit,
    quantityMilli: entry.quantityMilli,
    unitPrice: isSameCurrency ? entry.unitPrice : 0,
    taxRateBps: entry.taxRateBps,
    discount: null,
    inclusion: 'included',
    unitCost: isSameCurrency ? entry.unitCost : null,
  };
  return updateSection(quote, sectionId, { items: [...section.items, item] });
}

export function updateItem(quote: Quote, id: string, patch: Partial<LineItem>): Quote {
  return {
    ...quote,
    sections: quote.sections.map((section) =>
      section.items.some((item) => item.id === id)
        ? { ...section, items: patchById(section.items, id, patch) }
        : section,
    ),
  };
}

/** Counts exactly these optional lines, as the client chose them. Included lines stay as they are. */
export function chooseOptions(quote: Quote, chosenIds: readonly string[]): Quote {
  const chosen = new Set(chosenIds);
  return {
    ...quote,
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) =>
        item.inclusion === 'included'
          ? item
          : { ...item, inclusion: chosen.has(item.id) ? 'optional-selected' : 'optional' },
      ),
    })),
  };
}

export function removeItem(quote: Quote, id: string): Quote {
  return {
    ...quote,
    sections: quote.sections.map((section) => ({
      ...section,
      items: removeById(section.items, id),
    })),
  };
}

/** Moves a line by one place. At the edge of its section it continues into the next one. */
export function moveItem(quote: Quote, id: string, direction: Direction): Quote {
  const from = quote.sections.findIndex(({ items }) => items.some((item) => item.id === id));
  const source = quote.sections[from];
  const item = source?.items.find((candidate) => candidate.id === id);
  if (!source || !item) return quote;

  const items = moveWithin(source.items, id, direction);
  if (items !== source.items) return updateSection(quote, source.id, { items });

  const target = quote.sections[from + direction];
  if (!target || target.items.length >= LIMITS.itemsPerSection) return quote;
  return updateSection(removeItem(quote, id), target.id, {
    items: direction === 1 ? [item, ...target.items] : [...target.items, item],
  });
}

// Schedule

export function addMilestone(quote: Quote, id: string): Quote {
  const { milestones } = quote.schedule;
  if (milestones.length >= LIMITS.milestones) return quote;
  const end = Math.max(0, ...milestones.map((m) => m.startOffsetDays + m.durationDays));
  const milestone: Milestone = {
    id,
    title: '',
    description: '',
    startOffsetDays: Math.min(end, LIMITS.scheduleDays),
    durationDays: 5,
    deliverables: [],
  };
  return { ...quote, schedule: { ...quote.schedule, milestones: [...milestones, milestone] } };
}

export function updateMilestone(quote: Quote, id: string, patch: Partial<Milestone>): Quote {
  const milestones = patchById(quote.schedule.milestones, id, patch);
  return { ...quote, schedule: { ...quote.schedule, milestones } };
}

export function moveMilestone(quote: Quote, id: string, direction: Direction): Quote {
  const milestones = moveWithin(quote.schedule.milestones, id, direction);
  if (milestones === quote.schedule.milestones) return quote;
  return { ...quote, schedule: { ...quote.schedule, milestones } };
}

export function countLinkedStages(quote: Quote, milestoneId: string): number {
  return quote.paymentStages.filter(
    ({ due }) => due.kind === 'milestone' && due.milestoneId === milestoneId,
  ).length;
}

/** Payment stages tied to the milestone fall back to "on acceptance". */
export function removeMilestone(quote: Quote, id: string): Quote {
  return {
    ...quote,
    schedule: { ...quote.schedule, milestones: removeById(quote.schedule.milestones, id) },
    paymentStages: quote.paymentStages.map((stage) =>
      stage.due.kind === 'milestone' && stage.due.milestoneId === id
        ? { ...stage, due: { kind: 'acceptance' } }
        : stage,
    ),
  };
}

// Payment plan

/** A new stage takes whatever is left to reach 100%. */
export function addStage(quote: Quote, id: string): Quote {
  if (quote.paymentStages.length >= LIMITS.paymentStages) return quote;
  const assigned = quote.paymentStages.reduce((total, stage) => total + stage.shareBps, 0);
  const stage: PaymentStage = {
    id,
    label: '',
    shareBps: Math.max(0, FULL_RATE_BPS - assigned),
    due: { kind: 'acceptance' },
  };
  return { ...quote, paymentStages: [...quote.paymentStages, stage] };
}

export function updateStage(quote: Quote, id: string, patch: Partial<PaymentStage>): Quote {
  return { ...quote, paymentStages: patchById(quote.paymentStages, id, patch) };
}

export function removeStage(quote: Quote, id: string): Quote {
  return { ...quote, paymentStages: removeById(quote.paymentStages, id) };
}

export function moveStage(quote: Quote, id: string, direction: Direction): Quote {
  const paymentStages = moveWithin(quote.paymentStages, id, direction);
  return paymentStages === quote.paymentStages ? quote : { ...quote, paymentStages };
}

// Profile

/**
 * Brings a draft up to date with the sender profile. Currency and tax rates stay as they are:
 * changing them would silently change what the entered prices mean. Parts of the profile that
 * were never filled in do not wipe what the quote already has.
 */
export function applyProfile(quote: Quote, profile: SenderProfile): Quote {
  const filled = filledParts(profile);
  return {
    ...quote,
    sender: filled.sender ? profile.sender : quote.sender,
    brand: filled.brand ? profile.brand : quote.brand,
    terms: filled.terms ? profile.terms : quote.terms,
  };
}
