import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCatalogItem,
  buildClient,
  buildItem,
  buildJob,
  buildQuote,
  buildSection,
  buildTemplate,
} from '../domain/testing/builders';
import v1 from '../domain/testing/v1/indexeddb.json';
import v3 from '../domain/testing/v3/indexeddb.json';
import v4 from '../domain/testing/v4/indexeddb.json';
import { DEFAULT_SETTINGS, EMPTY_WORKSPACE, type Settings } from '../domain/workspace';
import {
  createIndexedDbRepository,
  RELEASE_DELAY_MS,
  type WorkspaceRepository,
} from './repository';

let databaseCount = 0;
let open: WorkspaceRepository[] = [];
const freshName = () => `test-${++databaseCount}`;
const connect = (name: string) => {
  const repository = createIndexedDbRepository(name);
  open.push(repository);
  return repository;
};

afterEach(async () => {
  await Promise.all(open.map((repository) => repository.close()));
  open = [];
});

describe('IndexedDB repository', () => {
  it('starts empty with default settings', async () => {
    expect(await connect(freshName()).load()).toEqual({ ...EMPTY_WORKSPACE, unreadableCount: 0 });
  });

  it('keeps everything across sessions', async () => {
    const name = freshName();
    const quote = buildQuote({ sections: [buildSection([buildItem({ unitCost: 1 })])] });
    const settings = { ...DEFAULT_SETTINGS, uiLanguage: 'en', numberPrefix: 'ABC' } as const;
    const library = {
      clients: [buildClient()],
      catalog: [buildCatalogItem()],
      templates: [buildTemplate()],
    };
    const jobs = [buildJob({ completedOn: '2026-05-04' })];
    const backupReminder = { lastBackupAt: '2026-05-04T10:00:00.000Z', dismissedAt: null };
    await connect(name).commit({
      put: [quote],
      jobs: { put: jobs },
      settings,
      counters: { 'ABC-2026': 2 },
      backupReminder,
      clients: { put: library.clients },
      catalog: { put: [...library.catalog, buildCatalogItem({ id: 'gone' })] },
      templates: { put: library.templates },
    });
    await connect(name).commit({ catalog: { deleteIds: ['gone'] } });

    expect(await connect(name).load()).toEqual({
      ...library,
      quotes: [quote],
      jobs,
      settings,
      counters: { 'ABC-2026': 2 },
      backupReminder,
      unreadableCount: 0,
    });
  });

  it('reads settings that were stored before profiles existed', async () => {
    const name = freshName();
    const repository = connect(name);
    await repository.load();
    const db = await openDB(name);
    await db.put('meta', { uiLanguage: null, numberPrefix: 'OLD' }, 'settings');
    db.close();
    expect((await repository.load()).settings).toEqual({
      ...DEFAULT_SETTINGS,
      numberPrefix: 'OLD',
    });
  });

  it('keeps the sender profile when something newer in the settings cannot be read', async () => {
    const name = freshName();
    const repository = connect(name);
    await repository.load();
    const db = await openDB(name);
    const profile = { ...DEFAULT_SETTINGS.profile, terms: 'Net 14' };
    const stored = { ...profile, bankAccounts: 'none' };
    const broken = { coach: 'loud', workdayMilli: 0, hourlyRate: { taxRateBps: 10_000 } };
    await db.put('meta', { ...DEFAULT_SETTINGS, profile: stored, ...broken }, 'settings');
    db.close();
    expect((await repository.load()).settings).toEqual({ ...DEFAULT_SETTINGS, profile });
  });

  it('saves nothing when any part of a change fails', async () => {
    const repository = connect(freshName());
    const kept = buildQuote({ id: 'kept' });
    await repository.commit({ put: [kept] });

    const uncloneable = { ...buildQuote(), title: (() => '') as unknown as string };
    await expect(
      repository.commit({ deleteIds: ['kept'], put: [buildQuote(), uncloneable] }),
    ).rejects.toThrow();

    expect((await repository.load()).quotes).toEqual([kept]);
  });

  it('reports unreadable records and leaves them in the database', async () => {
    const name = freshName();
    const repository = connect(name);
    await repository.commit({ put: [buildQuote({ id: 'good' })] });
    const db = await openDB(name);
    await db.put('quotes', { schemaVersion: 99 }, 'from-the-future');
    await db.put('catalog', { title: 'No price' }, 'broken');

    const loaded = await repository.load();

    expect(loaded.quotes.map((quote) => quote.id)).toEqual(['good']);
    expect(loaded.unreadableCount).toBe(2);
    expect(await db.get('quotes', 'from-the-future')).toEqual({ schemaVersion: 99 });
    db.close();
  });

  it('tells other tabs about changes, but not its own', async () => {
    const name = freshName();
    const [here, there] = [connect(name), connect(name)];
    const onHere = vi.fn();
    const onThere = vi.fn();
    here.onExternalChange(onHere);
    const unsubscribe = there.onExternalChange(onThere);

    await here.commit({ put: [buildQuote()] });
    await vi.waitFor(() => {
      expect(onThere).toHaveBeenCalledTimes(1);
    });
    expect(onHere).not.toHaveBeenCalled();
    unsubscribe();
  });
});

/** Rebuilds the database exactly as an earlier version had stored it. */
async function restoreDump(name: string, dump: typeof v1 | typeof v3 | typeof v4) {
  const db = await openDB(name, dump.version, {
    upgrade(database) {
      for (const store of Object.keys(dump.stores)) database.createObjectStore(store);
    },
  });
  for (const [store, records] of Object.entries(dump.stores)) {
    for (const [key, value] of records) await db.put(store, value, key as string);
  }
  return db;
}

/** What was added since to every quote of v3.0.1 and before. */
const withoutPackages = (quote: Record<string, unknown>) => ({
  ...quote,
  ...{ schemaVersion: 4, packages: null, bank: null, acceptedPackageId: null },
  signatureDataUrl: null,
  sections: (quote.sections as { items: object[] }[]).map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, packageIds: null })),
  })),
});

it('opens a database of v3.0.1 without loss, and does not rewrite it', async () => {
  const name = freshName();
  (await restoreDump(name, v3)).close();
  const repository = connect(name);
  const loaded = await repository.load();

  expect(loaded).toMatchObject({ unreadableCount: 0, jobs: [], counters: { 'TKL-2026': 5 } });
  expect(loaded.settings.profile).toMatchObject({
    sender: { company: 'Atölye Kuzey' },
    bankAccounts: {},
  });
  expect(loaded.quotes).toEqual(
    v3.stores.quotes.map(([, value]) => withoutPackages(value as Record<string, unknown>)),
  );
  expect([loaded.clients.length, loaded.catalog.length, loaded.templates.length]).toEqual([
    1, 1, 1,
  ]);

  const job = buildJob({ id: 'TKL-2026-004' });
  await repository.commit({ jobs: { put: [job] } });
  const db = await openDB(name);
  for (const [store, records] of Object.entries(v3.stores)) {
    expect(await db.getAll(store)).toEqual(records.map(([, value]) => value));
  }
  expect(await db.getAll('jobs')).toEqual([job]);
  db.close();
});

it('opens a database of v4.0.1 without loss, and does not rewrite it', async () => {
  const name = freshName();
  (await restoreDump(name, v4)).close();
  const repository = connect(name);
  const loaded = await repository.load();
  const stored = (store: keyof typeof v4.stores) =>
    v4.stores[store].map(([, value]) => value as Record<string, unknown>);
  const [, settings] = v4.stores.meta.find(([key]) => key === 'settings') as [string, Settings];

  expect(loaded).toEqual({
    quotes: stored('quotes').map((quote) => ({
      ...quote,
      schemaVersion: 4,
      signatureDataUrl: null,
    })),
    jobs: stored('jobs'),
    clients: stored('clients').map((client) => ({
      ...client,
      linkedNumbers: [],
      excludedNumbers: [],
    })),
    catalog: stored('catalog'),
    templates: stored('templates'),
    settings: {
      ...settings,
      profile: { ...settings.profile, signatureDataUrl: null },
    },
    counters: { 'TKL-2026': 7 },
    backupReminder: { lastBackupAt: null, dismissedAt: null },
    unreadableCount: 0,
  });

  const backupReminder = { lastBackupAt: null, dismissedAt: '2026-12-28T10:00:00.000Z' };
  await repository.commit({ backupReminder });
  const db = await openDB(name);
  for (const [store, records] of Object.entries(v4.stores)) {
    for (const [key, value] of records) expect(await db.get(store, key as string)).toEqual(value);
  }
  expect(await db.get('meta', 'backupReminder')).toEqual(backupReminder);
  db.close();
});

it('stops a tab that still runs v4.0.1, which would drop what it does not know', async () => {
  const name = freshName();
  const oldTab = await restoreDump(name, v4);
  const outdated = vi.fn(() => {
    oldTab.close();
  });
  oldTab.addEventListener('versionchange', outdated);
  expect((await connect(name).load()).quotes).toHaveLength(v4.stores.quotes.length);
  expect(outdated).toHaveBeenCalledTimes(1);
});

it('starts over with the reminder when its record cannot be read', async () => {
  const name = freshName();
  await connect(name).load();
  const db = await openDB(name);
  await db.put('meta', { lastBackupAt: 'yesterday' }, 'backupReminder');
  db.close();
  expect((await connect(name).load()).backupReminder).toEqual(EMPTY_WORKSPACE.backupReminder);
});

describe('a database of v1.0.0', () => {
  it('opens without loss and is not rewritten', async () => {
    const name = freshName();
    (await restoreDump(name, v1)).close();

    const loaded = await connect(name).load();

    expect(loaded.unreadableCount).toBe(0);
    expect(loaded.quotes).toHaveLength(v1.stores.quotes.length);
    expect(loaded.settings.uiLanguage).toBe('en');
    expect(loaded.settings.profile.sender.company).toBe('Atölye Kuzey');
    expect(loaded.settings.profile.brand.design).toBe('classic');
    expect(loaded.counters).toEqual({ 'TKL-2026': 14 });
    for (const [key, value] of v1.stores.quotes) {
      const before = value as Record<string, unknown>;
      expect(loaded.quotes.find((quote) => quote.id === key)).toEqual({
        ...withoutPackages(before),
        brand: { ...(before.brand as object), design: 'classic' },
        sentAt: null,
        decidedAt: null,
      });
    }

    const db = await openDB(name);
    expect(await db.getAll('quotes')).toEqual(v1.stores.quotes.map(([, value]) => value));
    db.close();
  });

  it('waits for an old tab that is still open, says so, and then goes on by itself', async () => {
    const name = freshName();
    const oldTab = await restoreDump(name, v1); // Like v1.0.0, it does not react to the upgrade.
    const onBlocked = vi.fn();
    const loading = connect(name).load(onBlocked);
    await vi.waitFor(() => {
      expect(onBlocked).toHaveBeenCalledTimes(1);
    });
    oldTab.close();
    expect((await loading).quotes).toHaveLength(v1.stores.quotes.length);
  });
});

it('makes way for a newer version, after time to save what is on screen', async () => {
  const name = freshName();
  const repository = connect(name);
  await repository.load();
  const onOutdated = vi.fn(() => void repository.commit({ put: [buildQuote({ id: 'typed' })] }));
  repository.onOutdated(onOutdated);

  const started = Date.now();
  const newer = await openDB(name, 99);

  expect(onOutdated).toHaveBeenCalledTimes(1);
  expect(Date.now() - started).toBeGreaterThanOrEqual(RELEASE_DELAY_MS - 50);
  expect(await newer.getAllKeys('quotes')).toEqual(['typed']);
  await expect(repository.commit({ put: [buildQuote()] })).rejects.toThrow();
  newer.close();
});
