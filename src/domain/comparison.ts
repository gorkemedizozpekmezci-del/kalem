/**
 * What changed between two revisions, from the point of view of the client.
 *
 * Works on `ClientQuote` only, so a changed cost can neither show up nor be guessed. Lines, payment
 * stages and milestones are matched by id, which revisions keep: a renamed line is a changed line,
 * not a removed and an added one.
 */
import type { ClientPaymentDue, ClientQuote } from './client-quote';
import type { Currency, Language, LineItem } from './quote';

type Milestone = ClientQuote['timeline']['milestones'][number];

/** Kept apart from its formatting, which depends on the language of the reader. */
export type Value =
  | { kind: 'text'; text: string }
  | { kind: 'date'; date: string }
  | { kind: 'money'; amount: number; currency: Currency }
  | { kind: 'rate'; rateBps: number }
  | { kind: 'quantity'; quantityMilli: number; unit: LineItem['unit'] }
  | { kind: 'inclusion'; inclusion: LineItem['inclusion'] }
  | { kind: 'section'; id: string; title: string }
  | { kind: 'due'; due: ClientPaymentDue }
  | { kind: 'period'; period: Pick<Milestone, 'startDay' | 'endDay' | 'startDate' | 'endDate'> }
  | { kind: 'language'; language: Language }
  | { kind: 'currency'; currency: Currency }
  | { kind: 'switch'; isOn: boolean };

type PartyField = keyof ClientQuote['client'];
export type Field =
  | PartyField
  | 'title'
  | 'issueDate'
  | 'validUntil'
  | 'language'
  | 'currency'
  | 'discount'
  | 'withholding'
  | 'signature'
  | 'description'
  | 'section'
  | 'inclusion'
  | 'quantity'
  | 'unitPrice'
  | 'tax'
  | 'net'
  | 'share'
  | 'amount'
  | 'due'
  | 'period'
  | 'deliverables'
  | 'skipWeekends'
  | 'notes'
  | 'terms';

/** `null` where one of the revisions has nothing. */
export interface FieldChange {
  field: Field;
  before: Value | null;
  after: Value | null;
}

export interface EntryChange {
  id: string;
  kind: 'added' | 'removed' | 'changed';
  /** The newer one; may be empty. */
  title: string;
  /** Everything of an added or removed entry, otherwise only what differs. */
  fields: FieldChange[];
}

export interface TotalChange {
  kind: 'subtotal' | 'discount' | 'netTotal' | 'tax' | 'grandTotal' | 'withholding' | 'payable';
  /** For `tax`, which has a row per rate. */
  rateBps: number | null;
  before: number;
  after: number;
}

export interface Comparison {
  details: FieldChange[];
  client: FieldChange[];
  sender: FieldChange[];
  /** Renamed sections. That lines were moved is part of `items`. */
  sections: { id: string; before: string; after: string }[];
  items: EntryChange[];
  schedule: FieldChange[];
  milestones: EntryChange[];
  stages: EntryChange[];
  texts: FieldChange[];
  /** Complete, including amounts that stayed the same. */
  totals: TotalChange[];
  currencies: { before: Currency; after: Currency };
  hasChanges: boolean;
}

type Fields = Partial<Record<Field, Value | null>>;

const text = (value: string): Value | null =>
  value.trim() === '' ? null : { kind: 'text', text: value };

const discountValue = (
  rateBps: number | null,
  amount: number,
  currency: Currency,
): Value | null => {
  if (rateBps !== null) return rateBps === 0 ? null : { kind: 'rate', rateBps };
  return amount === 0 ? null : { kind: 'money', amount, currency };
};

function isSame(a: Value | null, b: Value | null): boolean {
  // The new name of a section is reported once, not again for each of its lines.
  if (a?.kind === 'section' && b?.kind === 'section') return a.id === b.id;
  return JSON.stringify(a) === JSON.stringify(b);
}

function compareFields(before: Fields, after: Fields): FieldChange[] {
  const fields = Object.keys({ ...before, ...after }) as Field[];
  return fields
    .map((field) => ({ field, before: before[field] ?? null, after: after[field] ?? null }))
    .filter((change) => !isSame(change.before, change.after));
}

interface Entry {
  id: string;
  title: string;
  fields: Fields;
}

/** In the order of the newer revision, followed by what is gone. */
function compareEntries(before: readonly Entry[], after: readonly Entry[]): EntryChange[] {
  const old = new Map(before.map((entry) => [entry.id, entry]));
  const kept = new Set(after.map(({ id }) => id));
  return [
    ...after.map(({ id, title, fields }): EntryChange => {
      const previous = old.get(id);
      return {
        id,
        kind: previous ? 'changed' : 'added',
        title,
        fields: compareFields(previous?.fields ?? {}, fields),
      };
    }),
    ...before
      .filter(({ id }) => !kept.has(id))
      .map(({ id, title, fields }): EntryChange => {
        return { id, kind: 'removed', title, fields: compareFields(fields, {}) };
      }),
  ].filter(({ kind, fields }) => kind !== 'changed' || fields.length > 0);
}

function itemEntries(quote: ClientQuote): Entry[] {
  const { currency } = quote;
  const lines = new Map(
    [
      ...quote.sections.flatMap((section) =>
        section.lines.map((line) => ({ line, id: section.id, title: section.title })),
      ),
      ...quote.optionalLines.map((line) => ({
        line,
        id: line.sectionId,
        title: line.sectionTitle,
      })),
    ].map((entry) => [entry.line.id, entry]),
  );
  return quote.basis.lines.flatMap(({ id, isOptional, isSelected }) => {
    const entry = lines.get(id);
    if (!entry) return [];
    const { line } = entry;
    const chosen = isSelected ? 'optional-selected' : 'optional';
    return [
      {
        id,
        title: line.title,
        fields: {
          title: text(line.title),
          description: text(line.description),
          section: { kind: 'section', id: entry.id, title: entry.title },
          inclusion: { kind: 'inclusion', inclusion: isOptional ? chosen : 'included' },
          quantity: { kind: 'quantity', quantityMilli: line.quantityMilli, unit: line.unit },
          unitPrice: { kind: 'money', amount: line.unitPrice, currency },
          discount: discountValue(line.discountRateBps, line.discount, currency),
          tax: { kind: 'rate', rateBps: line.taxRateBps },
          net: { kind: 'money', amount: line.net, currency },
        },
      },
    ];
  });
}

const stageEntries = (quote: ClientQuote): Entry[] =>
  quote.paymentStages.map((stage) => ({
    id: stage.id,
    title: stage.label,
    fields: {
      title: text(stage.label),
      share: { kind: 'rate', rateBps: stage.shareBps },
      amount: { kind: 'money', amount: stage.amount, currency: quote.currency },
      due: { kind: 'due', due: stage.due },
    },
  }));

const milestoneEntries = (quote: ClientQuote): Entry[] =>
  quote.timeline.milestones.map((milestone) => {
    const { id, title, description, deliverables, startDay, endDay, startDate, endDate } =
      milestone;
    return {
      id,
      title,
      fields: {
        title: text(title),
        period: { kind: 'period', period: { startDay, endDay, startDate, endDate } },
        description: text(description),
        deliverables: text(deliverables.join('\n')),
      },
    };
  });

const detailFields = (quote: ClientQuote): Fields => ({
  title: text(quote.title),
  issueDate: { kind: 'date', date: quote.issueDate },
  validUntil: { kind: 'date', date: quote.validUntil },
  currency: { kind: 'currency', currency: quote.currency },
  discount: discountValue(quote.totals.discountRateBps, quote.totals.discount, quote.currency),
  withholding: quote.totals.withholding && {
    kind: 'rate',
    rateBps: quote.totals.withholding.rateBps,
  },
  language: { kind: 'language', language: quote.language },
  signature: { kind: 'switch', isOn: quote.showSignatureBlock },
});

const partyFields = (party: ClientQuote['client']): Fields => ({
  company: text(party.company),
  name: text(party.name),
  email: text(party.email),
  phone: text(party.phone),
  website: text(party.website),
  address: text(party.address),
  taxOffice: text(party.taxOffice),
  taxNumber: text(party.taxNumber),
});

/** Whether weekends count matters to the client only if there is a schedule. */
const scheduleFields = ({ timeline }: ClientQuote): Fields => ({
  skipWeekends:
    timeline.milestones.length > 0 ? { kind: 'switch', isOn: timeline.skipWeekends } : null,
});

function compareSections(before: ClientQuote, after: ClientQuote): Comparison['sections'] {
  const titles = (quote: ClientQuote) =>
    new Map([
      ...quote.optionalLines.map((line) => [line.sectionId, line.sectionTitle] as const),
      ...quote.sections.map((section) => [section.id, section.title] as const),
    ]);
  const old = titles(before);
  return [...titles(after)].flatMap(([id, title]) => {
    const previous = old.get(id);
    return previous === undefined || previous === title
      ? []
      : [{ id, before: previous, after: title }];
  });
}

function compareTotals(before: ClientQuote, after: ClientQuote): TotalChange[] {
  const [a, b] = [before.totals, after.totals];
  const row = (
    kind: TotalChange['kind'],
    amounts: [number, number],
    rateBps: number | null = null,
  ): TotalChange => ({ kind, rateBps, before: amounts[0], after: amounts[1] });
  const taxOf = (quote: ClientQuote, rateBps: number) =>
    quote.totals.taxes.find((tax) => tax.rateBps === rateBps)?.amount ?? 0;
  const rates = new Set([...a.taxes, ...b.taxes].map((tax) => tax.rateBps));

  const discount = row('discount', [-a.discount, -b.discount]);
  const withholding = row('withholding', [
    -(a.withholding?.amount ?? 0),
    -(b.withholding?.amount ?? 0),
  ]);
  const isUsed = (change: TotalChange) => change.before !== 0 || change.after !== 0;
  return [
    ...(isUsed(discount) ? [row('subtotal', [a.subtotal, b.subtotal]), discount] : []),
    row('netTotal', [a.netTotal, b.netTotal]),
    ...[...rates]
      .sort((x, y) => x - y)
      .map((rate) => row('tax', [taxOf(before, rate), taxOf(after, rate)], rate)),
    ...(isUsed(withholding) ? [row('grandTotal', [a.grandTotal, b.grandTotal]), withholding] : []),
    row('payable', [a.payable, b.payable]),
  ];
}

export function compareQuotes(before: ClientQuote, after: ClientQuote): Comparison {
  const changes = {
    details: compareFields(detailFields(before), detailFields(after)),
    client: compareFields(partyFields(before.client), partyFields(after.client)),
    sender: compareFields(partyFields(before.sender), partyFields(after.sender)),
    sections: compareSections(before, after),
    items: compareEntries(itemEntries(before), itemEntries(after)),
    schedule: compareFields(scheduleFields(before), scheduleFields(after)),
    milestones: compareEntries(milestoneEntries(before), milestoneEntries(after)),
    stages: compareEntries(stageEntries(before), stageEntries(after)),
    texts: compareFields(
      { notes: text(before.notes), terms: text(before.terms) },
      { notes: text(after.notes), terms: text(after.terms) },
    ),
  };
  const totals = compareTotals(before, after);
  return {
    ...changes,
    totals,
    currencies: { before: before.currency, after: after.currency },
    // Another order of the lines can move a rounding difference without changing any line.
    hasChanges:
      Object.values(changes).some((group) => group.length > 0) ||
      totals.some((total) => total.before !== total.after),
  };
}
