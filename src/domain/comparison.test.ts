import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toClientQuote } from './client-quote';
import { compareQuotes, type Comparison, type EntryChange } from './comparison';
import type { LineItem, Quote } from './quote';
import { createRevision, groupFamilies } from './lifecycle';
import { quoteArbitrary } from './testing/arbitraries';
import {
  buildAccount,
  buildItem,
  buildMilestone,
  buildQuote,
  buildSection,
} from './testing/builders';

const compare = (before: Quote, after: Quote) =>
  compareQuotes(toClientQuote(before), toClientQuote(after));

const item = buildItem({ id: 'design', title: 'Design', taxRateBps: 2_000, unitCost: 40_00 });
const extra = buildItem({ id: 'seo', title: 'SEO', taxRateBps: 1_000, inclusion: 'optional' });
const base = buildQuote({
  title: 'Shop',
  sections: [
    buildSection([item, extra], { id: 's1', title: 'Work' }),
    buildSection([buildItem({ id: 'support', title: 'Support' })], { id: 's2', title: 'After' }),
  ],
  paymentStages: [
    { id: 'p1', label: 'Deposit', shareBps: 5_000, due: { kind: 'acceptance' } },
    { id: 'p2', label: 'Rest', shareBps: 5_000, due: { kind: 'milestone', milestoneId: 'm1' } },
  ],
  schedule: {
    startDate: null,
    skipWeekends: true,
    milestones: [buildMilestone({ id: 'm1', title: 'Launch', deliverables: ['Site'] })],
  },
});

const changeItem = (id: string, change: Partial<LineItem>): Quote => ({
  ...base,
  sections: base.sections.map((section) => ({
    ...section,
    items: section.items.map((line) => (line.id === id ? { ...line, ...change } : line)),
  })),
});

/** The groups of a comparison in which something was found, without the totals. */
const found = (comparison: Comparison) =>
  Object.entries(comparison)
    .filter(
      ([group, changes]) => group !== 'totals' && Array.isArray(changes) && changes.length > 0,
    )
    .map(([group]) => group);
const fieldsOf = (entries: EntryChange[]) =>
  entries.map(({ id, kind, fields }) => [id, kind, fields.map(({ field }) => field)]);

describe('compareQuotes', () => {
  it('finds nothing between a quote and its untouched revision, except the dates', () => {
    const [family] = groupFamilies([{ ...base, status: 'sent' }]);
    if (!family) throw new Error('No family');
    const stamp = { id: 'new', now: '2026-02-01T09:00:00.000Z', today: '2026-02-01' };
    const revision = createRevision(family, stamp);
    const comparison = compare(family.current, revision);
    expect(found(comparison)).toEqual(['details']);
    expect(comparison.details.map(({ field }) => field)).toEqual(['issueDate', 'validUntil']);
    expect(compare(base, base).hasChanges).toBe(false);
  });

  it('never reveals that a cost was changed', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, fc.integer({ min: 0, max: 9_999_999 }), (quote, unitCost) => {
        const recosted = {
          ...quote,
          sections: quote.sections.map((section) => ({
            ...section,
            items: section.items.map((line) => ({ ...line, unitCost })),
          })),
        };
        const comparison = compare(quote, recosted);
        expect(comparison.hasChanges).toBe(false);
        expect(comparison).toEqual(compare(quote, quote));
      }),
    );
    const report = JSON.stringify(compare(base, changeItem('design', { unitCost: 7_77_31 })));
    expect(report).not.toMatch(/77731|cost|margin|profit|revenue/i);
  });

  it('gives the same changes the other way round', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, quoteArbitrary, (a, b) => {
        const [there, back] = [compare(a, b), compare(b, a)];
        expect(back.hasChanges).toBe(there.hasChanges);
        const swapped = (entries: EntryChange[]) =>
          entries.map(({ id, kind }) => [
            id,
            { added: 'removed', removed: 'added', changed: 'changed' }[kind],
          ]);
        const ids = (entries: unknown[]) => entries.map((entry) => JSON.stringify(entry)).sort();
        expect(ids(swapped(back.items))).toEqual(
          ids(there.items.map(({ id, kind }) => [id, kind])),
        );
        for (const [index, total] of there.totals.entries()) {
          expect(back.totals[index]).toMatchObject({ before: total.after, after: total.before });
        }
        expect(there.totals.at(-1)?.after).toBe(toClientQuote(b).totals.payable);
      }),
    );
  });

  it.each<[string, Partial<LineItem>, string[]]>([
    ['title', { title: 'UX' }, ['title']],
    ['description', { description: 'More' }, ['description']],
    ['quantity', { quantityMilli: 2_000 }, ['quantity', 'net']],
    ['unit', { unit: 'day' }, ['quantity']],
    ['price', { unitPrice: 200_00 }, ['unitPrice', 'net']],
    ['VAT', { taxRateBps: 1_000 }, ['tax']],
    ['discount', { discount: { kind: 'percent', rateBps: 1_000 } }, ['discount', 'net']],
    ['fixed discount', { discount: { kind: 'amount', amount: 5_00 } }, ['discount', 'net']],
    ['optional state', { inclusion: 'optional-selected' }, ['inclusion']],
  ])('matches lines by id and names the changed %s', (_, change, fields) => {
    const { items } = compare(base, changeItem('design', change));
    expect(fieldsOf(items)).toEqual([['design', 'changed', fields]]);
  });

  it('tells a selected optional line from an offered one', () => {
    const { items, totals } = compare(base, changeItem('seo', { inclusion: 'optional-selected' }));
    expect(items[0]?.fields).toEqual([
      {
        field: 'inclusion',
        before: { kind: 'inclusion', inclusion: 'optional' },
        after: { kind: 'inclusion', inclusion: 'optional-selected' },
      },
    ]);
    expect(totals.at(-1)).toEqual({
      kind: 'payable',
      rateBps: null,
      before: 220_00,
      after: 330_00,
    });
  });

  it('lists added and removed lines with everything they contain', () => {
    const added = buildItem({ id: 'new', title: 'New' });
    const after = {
      ...base,
      sections: [buildSection([added, item, extra], { id: 's1', title: 'Work' })],
    };
    const { items } = compare(base, after);
    const facts = ['title', 'section', 'inclusion', 'quantity', 'unitPrice', 'tax', 'net'];
    expect(fieldsOf(items)).toEqual([
      ['new', 'added', facts],
      ['support', 'removed', facts],
    ]);
    expect(items[1]?.fields.every(({ after: value }) => value === null)).toBe(true);
  });

  it('reports a renamed section once, and a moved line at the line', () => {
    const [first, second] = base.sections;
    if (!first || !second) throw new Error('No sections');
    const renamed = compare(base, { ...base, sections: [{ ...first, title: 'Build' }, second] });
    expect(found(renamed)).toEqual(['sections']);
    expect(renamed.sections).toEqual([{ id: 's1', before: 'Work', after: 'Build' }]);

    const moved = compare(base, {
      ...base,
      sections: [
        { ...first, items: [extra] },
        { ...second, items: [...second.items, item] },
      ],
    });
    expect(fieldsOf(moved.items)).toEqual([['design', 'changed', ['section']]]);
  });

  it.each<[string, Partial<Quote>, string[], string[]]>([
    ['title', { title: 'Shop 2' }, ['details'], ['title']],
    ['validity', { validUntil: '2026-03-01' }, ['details'], ['validUntil']],
    ['language', { language: 'en' }, ['details'], ['language']],
    ['signature block', { showSignatureBlock: false }, ['details'], ['signature']],
    [
      'withholding',
      { withholding: { enabled: true, rateBps: 2_000 } },
      ['details', 'stages'],
      ['withholding'],
    ],
    [
      'discount',
      { discount: { kind: 'percent', rateBps: 500 } },
      ['details', 'stages'],
      ['discount'],
    ],
  ])('finds a changed %s', (_, change, groups, details) => {
    const comparison = compare(base, { ...base, ...change });
    expect(found(comparison)).toEqual(groups);
    expect(comparison.details.map(({ field }) => field)).toEqual(details);
  });

  it('finds changes to people, texts, milestones and payments', () => {
    const [stage] = base.paymentStages;
    const [milestone] = base.schedule.milestones;
    if (!stage || !milestone) throw new Error('Incomplete quote');
    const comparison = compare(base, {
      ...base,
      client: { ...base.client, email: 'a@b.example' },
      sender: { ...base.sender, phone: '1' },
      notes: 'Hello',
      terms: 'Net 30',
      paymentStages: [{ ...stage, shareBps: 10_000, due: { kind: 'date', date: '2026-04-01' } }],
      schedule: {
        startDate: '2026-02-02',
        skipWeekends: false,
        milestones: [{ ...milestone, title: 'Go live', deliverables: ['Site', 'Guide'] }],
      },
    });
    expect(found(comparison)).toEqual([
      'client',
      'sender',
      'schedule',
      'milestones',
      'stages',
      'texts',
    ]);
    expect(fieldsOf(comparison.milestones)).toEqual([
      ['m1', 'changed', ['title', 'period', 'deliverables']],
    ]);
    expect(fieldsOf(comparison.stages)).toEqual([
      ['p1', 'changed', ['share', 'amount', 'due']],
      ['p2', 'removed', ['title', 'share', 'amount', 'due']],
    ]);
    expect(comparison.texts.map(({ field }) => field)).toEqual(['notes', 'terms']);
  });

  it('keeps both currencies, for the reader to see that amounts cannot be subtracted', () => {
    const comparison = compare(base, { ...base, currency: 'EUR' });
    expect(comparison.currencies).toEqual({ before: 'TRY', after: 'EUR' });
    expect(comparison.items.find(({ id }) => id === 'design')?.fields[0]).toEqual({
      field: 'unitPrice',
      before: { kind: 'money', amount: 100_00, currency: 'TRY' },
      after: { kind: 'money', amount: 100_00, currency: 'EUR' },
    });
  });

  it('shows all totals, with discount and withholding only where there are any', () => {
    const kinds = (quote: Quote) => compare(base, quote).totals.map(({ kind }) => kind);
    expect(kinds(base)).toEqual(['netTotal', 'tax', 'tax', 'payable']);
    expect(
      kinds({
        ...base,
        discount: { kind: 'amount', amount: 10_00 },
        withholding: { enabled: true, rateBps: 2_000 },
      }),
    ).toEqual([
      'subtotal',
      'discount',
      'netTotal',
      'tax',
      'tax',
      'grandTotal',
      'withholding',
      'payable',
    ]);
  });
});

it('says that the bank account is another one, but not that it is written differently', () => {
  const account = buildAccount();
  const details = (after: Quote) => compare({ ...base, bank: account }, after).details;
  expect(details({ ...base, bank: null })).toMatchObject([{ field: 'bank', after: null }]);
  expect(details({ ...base, bank: buildAccount({ bankName: 'Other' }) })).toMatchObject([
    { field: 'bank', after: { kind: 'text', text: expect.stringContaining('Other') as string } },
  ]);
  const compact = { ...account, iban: account.iban.replaceAll(' ', '') };
  expect(details({ ...base, bank: compact })).toEqual([]);
});

it('says that a signature was added or removed, but not that it is another one', () => {
  const signed = (data: string | null) =>
    toClientQuote(buildQuote({ signatureDataUrl: data && `data:image/png;base64,${data}` }));
  expect(compareQuotes(signed(null), signed('AAAA')).details).toEqual([
    {
      field: 'senderSignature',
      before: { kind: 'switch', isOn: false },
      after: { kind: 'switch', isOn: true },
    },
  ]);
  expect(compareQuotes(signed('AAAA'), signed('BBBB')).hasChanges).toBe(false);
});
