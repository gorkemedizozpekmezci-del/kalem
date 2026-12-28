import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createQuoteBackup,
  createWorkspaceBackup,
  parseBackup,
  planImport,
  resolveImport,
  type Backup,
  type ConflictDecision,
} from './backup';
import { groupFamilies } from './lifecycle';
import type { Quote } from './quote';
import { quoteArbitrary } from './testing/arbitraries';
import { buildItem, buildQuote, buildSection } from './testing/builders';
import { applyChanges, DEFAULT_SETTINGS, EMPTY_WORKSPACE, type Workspace } from './workspace';

const exportedAt = '2026-06-01T10:00:00.000Z';
const workspaceOf = (quotes: Quote[], overrides: Partial<Workspace> = {}): Workspace => ({
  ...EMPTY_WORKSPACE,
  quotes,
  ...overrides,
});
const backupOf = (quotes: Quote[], overrides: Partial<Workspace> = {}) =>
  createWorkspaceBackup(workspaceOf(quotes, overrides), exportedAt);

function runImport(
  workspace: Workspace,
  backup: Backup,
  decisions: Record<string, ConflictDecision> = {},
) {
  let id = 0;
  const { changes, summary } = resolveImport(
    workspace,
    backup,
    new Map(Object.entries(decisions)),
    {
      newId: () => `copy-${++id}`,
      year: 2026,
    },
  );
  return { summary, result: applyChanges(workspace, changes) };
}

describe('backup files', () => {
  it('restore exactly what was exported, internal costs included', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, (quote) => {
        const backup = backupOf([quote], { counters: { 'TKL-2026': 4 } });
        expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
      }),
    );
  });

  it('carry every revision of a single exported quote', () => {
    const [family] = groupFamilies([
      buildQuote({ revision: 1, status: 'sent' }),
      buildQuote({ revision: 2 }),
    ]);
    if (!family) throw new Error('No family');
    const parsed = parseBackup(JSON.stringify(createQuoteBackup(family, [], exportedAt)));
    expect(parsed.ok && parsed.backup.kind).toBe('quote');
    expect(parsed.ok && parsed.backup.quotes.map((quote) => quote.revision)).toEqual([2, 1]);
  });
});

describe('parseBackup', () => {
  it.each([
    ['not-json', '{"format":'],
    ['not-kalem', '[]'],
    ['not-kalem', '{"name":"package.json"}'],
    ['newer-version', '{"format":"kalem-backup","version":5,"quotes":"unknown shape"}'],
  ])('reports %s for %s', (code, text) => {
    expect(parseBackup(text)).toEqual({ ok: false, error: { code } });
  });

  it('rejects the whole file and names the invalid quote and field', () => {
    const broken = buildQuote({
      number: 'TKL-2026-002',
      revision: 3,
      sections: [buildSection([buildItem({ unitPrice: 10.5 })])],
    });
    expect(parseBackup(JSON.stringify(backupOf([buildQuote(), broken])))).toEqual({
      ok: false,
      error: {
        code: 'invalid',
        issues: [{ quote: 'TKL-2026-002-R3', field: 'sections.0.items.0.unitPrice' }],
      },
    });
  });

  it('falls back to the position when the quote has no readable number', () => {
    const text = JSON.stringify({ ...backupOf([]), quotes: [{ number: 5 }] });
    const parsed = parseBackup(text);
    if (parsed.ok || parsed.error.code !== 'invalid') throw new Error('Expected issues');
    expect(new Set(parsed.error.issues.map((issue) => issue.quote))).toEqual(new Set(['#1']));
  });

  it('reports problems outside the quotes', () => {
    const text = JSON.stringify({ ...backupOf([]), exportedAt: 'yesterday' });
    expect(parseBackup(text)).toMatchObject({
      error: { issues: [{ quote: null, field: 'exportedAt' }] },
    });
  });

  it.each<[string, Quote[]]>([
    ['id', [buildQuote({ id: 'x', number: 'A' }), buildQuote({ id: 'x', number: 'B' })]],
    ['number and revision', [buildQuote({ number: 'A' }), buildQuote({ number: 'A' })]],
  ])('rejects files with a duplicate %s', (_, quotes) => {
    expect(parseBackup(JSON.stringify(backupOf(quotes))).ok).toBe(false);
  });
});

/** Quotes without anything noted about the work. */
const planQuotes = (existing: Quote[], incoming: Quote[]) =>
  planImport({ quotes: existing, jobs: [] }, { quotes: incoming, jobs: [] });

describe('planImport', () => {
  const local = buildQuote({ id: 'local', number: 'TKL-2026-001', title: 'Local' });

  it('separates new, unchanged and conflicting quotes', () => {
    const plan = planQuotes(
      [local, buildQuote({ id: 'same', number: 'S', title: 'Same' })],
      [
        buildQuote({ id: 'other', number: 'TKL-2026-001', title: 'Unrelated' }),
        buildQuote({ id: 'same', number: 'S', title: 'Same' }),
        buildQuote({ id: 'new', number: 'N' }),
      ],
    );
    expect(plan.added.map((family) => family.number)).toEqual(['N']);
    expect(plan.unchanged.map((family) => family.number)).toEqual(['S']);
    expect(plan.conflicts.map((conflict) => conflict.incoming.number)).toEqual(['TKL-2026-001']);
  });

  it('sees a conflict when only the id matches', () => {
    const plan = planQuotes([local], [{ ...local, number: 'RENAMED' }]);
    expect(plan.conflicts[0]?.local[0]?.number).toBe('TKL-2026-001');
  });

  it('does not mix an unrelated later revision into a local quote', () => {
    const plan = planQuotes([local], [buildQuote({ number: 'TKL-2026-001', revision: 2 })]);
    expect(plan.added).toEqual([]);
    expect(plan.conflicts).toHaveLength(1);
  });

  it('has nothing to do for an older backup of a quote that only gained revisions', () => {
    const newer = buildQuote({ number: local.number, revision: 2 });
    expect(planQuotes([local, newer], [local]).unchanged).toHaveLength(1);
  });
});

describe('resolveImport', () => {
  const local = buildQuote({ id: 'a', number: 'TKL-2026-001', title: 'Local' });
  const localRevision = buildQuote({ id: 'b', number: 'TKL-2026-001', revision: 2 });
  const incoming = buildQuote({ id: 'a', number: 'TKL-2026-001', title: 'Incoming' });

  it('overwrites nothing unless told to', () => {
    const workspace = workspaceOf([local]);
    const { result, summary } = runImport(workspace, backupOf([incoming]));
    expect(result.quotes).toEqual([local]);
    expect(summary).toMatchObject({ skipped: 1, replaced: 0 });
  });

  it('replaces the whole family, so revisions of both sides never mix', () => {
    const { result } = runImport(workspaceOf([local, localRevision]), backupOf([incoming]), {
      'TKL-2026-001': 'replace',
    });
    expect(result.quotes).toEqual([incoming]);
  });

  it('adds copies under fresh ids and one free number per quote', () => {
    const incomingRevision = buildQuote({ id: 'c', number: 'TKL-2026-001', revision: 2 });
    const { result, summary } = runImport(
      workspaceOf([local]),
      // 002 arrives as a new quote in the same file, so the copy has to become 003.
      backupOf([incoming, incomingRevision, buildQuote({ id: 'n', number: 'TKL-2026-002' })]),
      { 'TKL-2026-001': 'copy' },
    );

    const copies = result.quotes.filter((quote) => quote.number === 'TKL-2026-003');
    expect(copies.map((quote) => [quote.id, quote.revision])).toEqual([
      ['copy-1', 2],
      ['copy-2', 1],
    ]);
    expect(result.quotes).toContainEqual(local);
    expect(summary).toEqual({
      added: 1,
      copied: 1,
      replaced: 0,
      skipped: 0,
      unchanged: 0,
      library: { added: 0, replaced: 0, kept: 0 },
      linked: 0,
    });
    expect(result.counters).toEqual({ 'TKL-2026': 3 });
  });

  it('restores settings only into an empty workspace', () => {
    const settings = { ...DEFAULT_SETTINGS, uiLanguage: 'en', numberPrefix: 'ABC' } as const;
    const backup = backupOf([incoming], { settings, counters: { 'ABC-2026': 8 } });
    expect(runImport(workspaceOf([]), backup).result.settings).toEqual(settings);

    const occupied = runImport(workspaceOf([local], { counters: { 'ABC-2026': 9 } }), backup);
    expect(occupied.result.settings).toEqual(DEFAULT_SETTINGS);
    expect(occupied.result.counters).toEqual({ 'ABC-2026': 9 });
  });

  it('leaves settings and counters alone when importing a single quote', () => {
    const [family] = groupFamilies([incoming]);
    if (!family) throw new Error('No family');
    const workspace = workspaceOf([], { counters: { 'TKL-2026': 5 } });
    const { result } = runImport(workspace, createQuoteBackup(family, [], exportedAt));
    expect(result).toEqual({ ...workspace, quotes: [incoming] });
  });

  it('keeps ids and numbers unique for any mix of decisions', async () => {
    const quote = fc
      .record({ id: fc.integer({ min: 1, max: 6 }), family: fc.integer({ min: 1, max: 4 }) })
      .map(({ id, family }) => ({ id: `q${id}`, number: `TKL-2026-00${family}` }));
    const quotes = fc
      .uniqueArray(quote, { maxLength: 6, selector: ({ id }) => id })
      .map((seeds) =>
        seeds.map((seed, index) =>
          buildQuote({ ...seed, revision: index + 1, title: `Title ${index}` }),
        ),
      );
    const decision = fc.constantFrom<ConflictDecision>('skip', 'copy', 'replace');

    await fc.assert(
      fc.property(quotes, quotes, fc.array(decision, { minLength: 4, maxLength: 4 }), (a, b, d) => {
        const decisions = Object.fromEntries(d.map((value, i) => [`TKL-2026-00${i + 1}`, value]));
        const { quotes: all } = runImport(workspaceOf(a), backupOf(b), decisions).result;
        expect(new Set(all.map(({ id }) => id)).size).toBe(all.length);
        expect(new Set(all.map((q) => `${q.number}/${q.revision}`)).size).toBe(all.length);
      }),
    );
  });
});
