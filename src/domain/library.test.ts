import { describe, expect, it } from 'vitest';
import { createWorkspaceBackup, parseBackup, resolveImport } from './backup';
import {
  clientName,
  findSimilarClient,
  findSimilarItem,
  planLibraryImport,
  templateSchema,
  toCatalogValues,
  type Library,
} from './library';
import { EMPTY_PARTY } from './profile';
import {
  buildCatalogItem,
  buildClient,
  buildItem,
  buildMilestone,
  buildTemplate,
} from './testing/builders';
import { applyChanges, DEFAULT_SETTINGS, EMPTY_WORKSPACE } from './workspace';

const library: Library = {
  clients: [buildClient({ company: 'Işık A.Ş.', name: 'Deniz' }, { id: 'c' })],
  catalog: [buildCatalogItem({ id: 'i', title: 'Audit', currency: 'EUR' })],
  templates: [buildTemplate({ id: 't' })],
};
const workspace = { ...EMPTY_WORKSPACE, ...library };
const exportedAt = '2026-06-01T10:00:00.000Z';
const context = { newId: () => 'unused', year: 2026 };

describe('saving from a quote', () => {
  it('finds the client whatever the case, but not a colleague or a blank one', () => {
    const party = { ...EMPTY_PARTY, company: ' işık a.ş. ', name: 'DENIZ' };
    expect(findSimilarClient(library.clients, party)?.id).toBe('c');
    expect(findSimilarClient(library.clients, { ...party, name: 'Ali' })).toBeUndefined();
    expect(findSimilarClient([buildClient({ company: '' })], EMPTY_PARTY)).toBeUndefined();
    expect(clientName({ ...EMPTY_PARTY, company: ' ', name: 'Ali' })).toBe('Ali');
  });

  it('tells the same service in two currencies apart', () => {
    expect(findSimilarItem(library.catalog, { title: 'audit', currency: 'EUR' })?.id).toBe('i');
    expect(findSimilarItem(library.catalog, { title: 'audit', currency: 'TRY' })).toBeUndefined();
    expect(
      findSimilarItem([buildCatalogItem({ title: '' })], { title: ' ', currency: 'TRY' }),
    ).toBe(undefined);
  });

  it('leaves the discount behind and never wipes a known cost', () => {
    const line = buildItem({ unitCost: null, discount: { kind: 'percent', rateBps: 500 } });
    const [known] = library.catalog;
    expect(toCatalogValues(line, 'EUR', known).unitCost).toBe(known?.unitCost);
    expect(toCatalogValues({ ...line, unitCost: 0 }, 'EUR', known).unitCost).toBe(0);
    expect(toCatalogValues(line, 'EUR')).toEqual({
      title: 'Item',
      description: '',
      unit: 'hour',
      quantityMilli: 1_000,
      currency: 'EUR',
      unitPrice: 100_00,
      taxRateBps: 0,
      unitCost: null,
    });
  });
});

describe('templates', () => {
  const milestone = buildMilestone({ id: 'm' });
  const stage = { id: 'p', label: '', shareBps: 10_000 };
  it('allow payments some days after the issue date, but no fixed dates', () => {
    const due = (value: unknown) =>
      templateSchema.safeParse({ ...buildTemplate(), paymentStages: [{ ...stage, due: value }] })
        .success;
    expect(due({ kind: 'after-issue', days: 30 })).toBe(true);
    expect(due({ kind: 'acceptance' })).toBe(true);
    expect(due({ kind: 'date', date: '2026-01-01' })).toBe(false);
    expect(due({ kind: 'milestone', milestoneId: 'm' })).toBe(false);
  });
  it('accept a payment tied to one of their milestones', () => {
    const template = buildTemplate({
      schedule: { skipWeekends: true, milestones: [milestone] },
      paymentStages: [{ ...stage, due: { kind: 'milestone', milestoneId: 'm' } }],
    });
    expect(templateSchema.safeParse(template).success).toBe(true);
  });
});

describe('the library in backups', () => {
  const backup = createWorkspaceBackup(workspace, exportedAt);

  it('survives the round trip, internal costs included', () => {
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
    const { changes, summary } = resolveImport(EMPTY_WORKSPACE, backup, new Map(), context);
    expect(applyChanges(EMPTY_WORKSPACE, changes)).toEqual({
      ...workspace,
      // Everything here is in that file.
      backupReminder: { lastBackupAt: exportedAt, dismissedAt: null },
    });
    expect(summary.library).toEqual({ added: 3, replaced: 0, kept: 0 });
  });

  it('rejects duplicate ids and names the place of an invalid value', () => {
    const twice = { ...backup, clients: [...library.clients, ...library.clients] };
    expect(parseBackup(JSON.stringify(twice))).toMatchObject({
      error: { issues: [{ quote: null, field: 'clients' }] },
    });
    const invalid = { ...backup, catalog: [{ ...library.catalog[0], unitPrice: 0.5 }] };
    expect(parseBackup(JSON.stringify(invalid))).toMatchObject({
      error: { issues: [{ quote: null, field: 'catalog.0.unitPrice' }] },
    });
  });

  it('keeps local entries unless told to replace them', () => {
    const local = {
      ...workspace,
      clients: [buildClient({ company: 'Renamed' }, { id: 'c' }), buildClient({}, { id: 'own' })],
    };
    const run = (replaceLibrary: boolean) => {
      const result = resolveImport(local, backup, new Map(), { ...context, replaceLibrary });
      const { clients } = applyChanges(local, result.changes);
      return {
        summary: result.summary.library,
        names: clients.map(({ party }) => party.company).toSorted(),
      };
    };
    expect(run(false)).toEqual({
      summary: { added: 0, replaced: 0, kept: 1 },
      names: ['Client', 'Renamed'],
    });
    expect(run(true)).toEqual({
      summary: { added: 0, replaced: 1, kept: 0 },
      names: ['Client', 'Işık A.Ş.'],
    });
  });

  it('recognizes the same content under another id', () => {
    const elsewhere = library.clients.map((client) => ({
      ...client,
      id: 'other',
      updatedAt: exportedAt,
    }));
    const plan = planLibraryImport(library, { ...library, clients: elsewhere });
    expect(plan.unchangedCount).toBe(3);
    expect(plan.added.clients).toEqual([]);
  });

  it('does not replace the settings of someone who only has a library so far', () => {
    const own = { ...workspace, settings: { ...DEFAULT_SETTINGS, numberPrefix: 'OWN' } };
    const { changes } = resolveImport(own, backup, new Map(), context);
    expect(changes.settings?.numberPrefix).toBe('OWN');
  });
});
