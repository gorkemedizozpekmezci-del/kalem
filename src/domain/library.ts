/**
 * The author's own directory: clients, catalog items and templates to start quotes from.
 *
 * Quotes get a copy and keep no link, so changing or deleting an entry never touches a quote. A
 * client knows which quotes the author has assigned to it, see `client-links.ts`.
 * Catalog items and templates contain INTERNAL costs.
 */
import { z } from 'zod';
import {
  checkReferences,
  currencySchema,
  designSchema,
  discountSchema,
  idSchema,
  isWithinLineLimit,
  languageSchema,
  LIMITS,
  LINE_LIMIT_ISSUE,
  longTextSchema,
  packagesSchema,
  partySchema,
  paymentStageSchema,
  quantityMilliSchema,
  quoteNumberSchema,
  quoteSchema,
  rateBpsSchema,
  scheduleSchema,
  shortTextSchema,
  unitAmountSchema,
  unitSchema,
  type LineItem,
  type Party,
} from './quote';
import { foldForSearch } from './search';

export const clientSchema = z.object({
  id: idSchema,
  party: partySchema,
  // Added in v5: clients saved by earlier versions have none.
  linkedNumbers: z.array(quoteNumberSchema).default([]),
  excludedNumbers: z.array(quoteNumberSchema).default([]),
  updatedAt: z.iso.datetime(),
});

export const catalogItemSchema = z
  .object({
    id: idSchema,
    title: shortTextSchema,
    description: longTextSchema,
    unit: unitSchema,
    /** What a new line starts with. */
    quantityMilli: quantityMilliSchema,
    /** Prices are only meaningful together with their currency; nothing is ever converted. */
    currency: currencySchema,
    unitPrice: unitAmountSchema,
    taxRateBps: rateBpsSchema,
    /** INTERNAL. `null` means "not entered". */
    unitCost: unitAmountSchema.nullable(),
    updatedAt: z.iso.datetime(),
  })
  .refine(isWithinLineLimit, LINE_LIMIT_ISSUE);

/** A hundred years: anything later is a typing mistake. */
export const MAX_DAYS_AFTER_ISSUE = 36_500;

const { sections, withholding, showSignatureBlock } = quoteSchema.shape;
const [onAcceptance, onMilestone] = paymentStageSchema.shape.due.options;

/** Content of a quote without anything that belongs to one client, sender or point in time. */
export const templateSchema = z
  .object({
    id: idSchema,
    /** How the author finds it; never shown to clients. */
    name: shortTextSchema,
    title: shortTextSchema,
    language: languageSchema,
    currency: currencySchema,
    design: designSchema,
    sections,
    // Added in v4: templates saved by earlier versions have none.
    packages: packagesSchema.nullable().default(null),
    discount: discountSchema.nullable(),
    withholding,
    paymentStages: z
      .array(
        paymentStageSchema.extend({
          due: z.discriminatedUnion('kind', [
            onAcceptance,
            onMilestone,
            /** Replaces a fixed date, which would be outdated in the next quote. */
            z.object({
              kind: z.literal('after-issue'),
              days: z.int().min(0).max(MAX_DAYS_AFTER_ISSUE),
            }),
          ]),
        }),
      )
      .max(LIMITS.paymentStages),
    schedule: scheduleSchema.omit({ startDate: true }),
    notes: longTextSchema,
    terms: longTextSchema,
    showSignatureBlock,
    updatedAt: z.iso.datetime(),
  })
  .superRefine(checkReferences);

export type SavedClient = z.infer<typeof clientSchema>;
export type CatalogItem = z.infer<typeof catalogItemSchema>;
export type SavedTemplate = z.infer<typeof templateSchema>;

export interface Library {
  clients: SavedClient[];
  catalog: CatalogItem[];
  templates: SavedTemplate[];
}
export const LIBRARY_KINDS = ['clients', 'catalog', 'templates'] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];
export type LibraryEntry = Library[LibraryKind][number];

export const librarySchemas = {
  clients: clientSchema,
  catalog: catalogItemSchema,
  templates: templateSchema,
} satisfies { [K in LibraryKind]: z.ZodType<Library[K][number]> };

export const EMPTY_LIBRARY: Library = { clients: [], catalog: [], templates: [] };

export const isLibraryEmpty = (library: Library) =>
  LIBRARY_KINDS.every((kind) => library[kind].length === 0);

/** What the author fills in; the rest is bookkeeping. */
export type CatalogValues = Omit<CatalogItem, 'id' | 'updatedAt'>;

export const clientName = (party: Party) => party.company.trim() || party.name.trim();

const isSameText = (a: string, b: string) => foldForSearch(a.trim()) === foldForSearch(b.trim());

/** The entry the author most likely means when saving this client again. */
export function findSimilarClient(
  clients: readonly SavedClient[],
  party: Party,
): SavedClient | undefined {
  if (clientName(party) === '') return undefined;
  return clients.find(
    (client) =>
      isSameText(client.party.company, party.company) && isSameText(client.party.name, party.name),
  );
}

/** Prices in different currencies are different entries, even under the same title. */
export function findSimilarItem(
  catalog: readonly CatalogItem[],
  values: Pick<CatalogValues, 'title' | 'currency'>,
): CatalogItem | undefined {
  if (values.title.trim() === '') return undefined;
  return catalog.find(
    (item) => item.currency === values.currency && isSameText(item.title, values.title),
  );
}

/** Discounts and the role in the quote stay behind: they belong to that quote. */
export function toCatalogValues(
  item: LineItem,
  currency: CatalogItem['currency'],
  replaced?: CatalogItem,
): CatalogValues {
  return {
    title: item.title,
    description: item.description,
    unit: item.unit,
    quantityMilli: item.quantityMilli,
    currency,
    unitPrice: item.unitPrice,
    taxRateBps: item.taxRateBps,
    // A line without a cost must not wipe the one in the catalog.
    unitCost: item.unitCost ?? replaced?.unitCost ?? null,
  };
}

/** Whether saving `values` again would change nothing about the entry they are in already. */
export const isSameContent = <T extends object>(values: T, saved: T): boolean =>
  (Object.keys(values) as (keyof T)[]).every((key) => values[key] === saved[key]);

export interface LibraryImportPlan {
  added: Library;
  /** The same entry with other content. */
  different: Library;
  unchangedCount: number;
}

/** Without the links of a client, which are merged instead of compared, see `mergeLinks`. */
const contentOf = (entry: LibraryEntry) =>
  JSON.stringify('party' in entry ? { party: entry.party } : { ...entry, id: '', updatedAt: '' });

/** The entry here that a client of a file is about: the same content, or else the same id. */
export function findCounterpart(
  clients: readonly SavedClient[],
  incoming: SavedClient,
): SavedClient | undefined {
  const content = contentOf(incoming);
  const same = clients.filter((client) => contentOf(client) === content);
  const hasSameId = ({ id }: SavedClient) => id === incoming.id;
  return same.find(hasSameId) ?? same[0] ?? clients.find(hasSameId);
}

function planKind<T extends LibraryEntry>(local: readonly T[], incoming: readonly T[]) {
  const localById = new Map(local.map((entry) => [entry.id, entry]));
  // Two devices may have saved the very same client on their own; one copy is enough.
  const known = new Set(local.map(contentOf));
  const plan = { added: [] as T[], different: [] as T[], unchanged: 0 };
  for (const entry of incoming) {
    const content = contentOf(entry);
    if (known.has(content)) plan.unchanged += 1;
    else (localById.has(entry.id) ? plan.different : plan.added).push(entry);
    known.add(content);
  }
  return plan;
}

export function planLibraryImport(local: Library, incoming: Library): LibraryImportPlan {
  const clients = planKind(local.clients, incoming.clients);
  const catalog = planKind(local.catalog, incoming.catalog);
  const templates = planKind(local.templates, incoming.templates);
  return {
    added: { clients: clients.added, catalog: catalog.added, templates: templates.added },
    different: {
      clients: clients.different,
      catalog: catalog.different,
      templates: templates.different,
    },
    unchangedCount: clients.unchanged + catalog.unchanged + templates.unchanged,
  };
}

export const countEntries = (library: Library) =>
  LIBRARY_KINDS.reduce((total, kind) => total + library[kind].length, 0);
