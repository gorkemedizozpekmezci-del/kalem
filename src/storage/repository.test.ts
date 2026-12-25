import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCatalogItem,
  buildClient,
  buildItem,
  buildQuote,
  buildSection,
  buildTemplate,
} from '../domain/testing/builders';
import v1 from '../domain/testing/v1/indexeddb.json';
import { DEFAULT_SETTINGS, EMPTY_WORKSPACE } from '../domain/workspace';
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
    await connect(name).commit({
      put: [quote],
      settings,
      counters: { 'ABC-2026': 2 },
      clients: { put: library.clients },
      catalog: { put: [...library.catalog, buildCatalogItem({ id: 'gone' })] },
      templates: { put: library.templates },
    });
    await connect(name).commit({ catalog: { deleteIds: ['gone'] } });

    expect(await connect(name).load()).toEqual({
      ...library,
      quotes: [quote],
      settings,
      counters: { 'ABC-2026': 2 },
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

/** Rebuilds the database exactly as v1.0.0 had stored it. */
async function restoreV1(name: string) {
  const db = await openDB(name, v1.version, {
    upgrade(database) {
      for (const store of Object.keys(v1.stores)) database.createObjectStore(store);
    },
  });
  for (const [store, records] of Object.entries(v1.stores)) {
    for (const [key, value] of records) await db.put(store, value, key as string);
  }
  return db;
}

describe('a database of v1.0.0', () => {
  it('opens without loss and is not rewritten', async () => {
    const name = freshName();
    (await restoreV1(name)).close();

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
        ...before,
        schemaVersion: 2,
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
    const oldTab = await restoreV1(name); // Like v1.0.0, it does not react to the upgrade.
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
