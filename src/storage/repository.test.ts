import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildItem, buildQuote, buildSection } from '../domain/testing/builders';
import { DEFAULT_SETTINGS } from '../domain/workspace';
import { createIndexedDbRepository, type WorkspaceRepository } from './repository';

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
    expect(await connect(freshName()).load()).toEqual({
      quotes: [],
      settings: DEFAULT_SETTINGS,
      counters: {},
      unreadableCount: 0,
    });
  });

  it('keeps everything across sessions', async () => {
    const name = freshName();
    const quote = buildQuote({ sections: [buildSection([buildItem({ unitCost: 1 })])] });
    const settings = { ...DEFAULT_SETTINGS, uiLanguage: 'en', numberPrefix: 'ABC' } as const;
    await connect(name).commit({ put: [quote], settings, counters: { 'ABC-2026': 2 } });

    expect(await connect(name).load()).toEqual({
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

    const loaded = await repository.load();

    expect(loaded.quotes.map((quote) => quote.id)).toEqual(['good']);
    expect(loaded.unreadableCount).toBe(1);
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
