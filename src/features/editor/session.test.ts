import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Quote } from '../../domain/quote';
import { buildQuote } from '../../domain/testing/builders';
import { createEditSession } from './session';

const setup = () => {
  const persist = vi.fn((quote: Quote) => Promise.resolve(quote));
  const session = createEditSession(buildQuote({ title: 'A' }), persist);
  const setTitle = (title: string, key?: string) => {
    session.edit((quote) => ({ ...quote, title }), key);
  };
  const title = () => session.store.getState().quote.title;
  const saveState = () => session.store.getState().save.kind;
  const savedTitles = () => persist.mock.calls.map(([quote]) => quote.title);
  return { session, persist, setTitle, title, saveState, savedTitles };
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('autosave', () => {
  it('saves once after a pause in typing', async () => {
    const { setTitle, saveState, savedTitles } = setup();
    setTitle('AB');
    await vi.advanceTimersByTimeAsync(400);
    setTitle('ABC');
    expect(saveState()).toBe('pending');
    await vi.advanceTimersByTimeAsync(400);
    expect(savedTitles()).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(savedTitles()).toEqual(['ABC']);
    expect(saveState()).toBe('saved');
  });

  it('starts writing synchronously on flush, so it also works while the page closes', () => {
    const { session, setTitle, savedTitles } = setup();
    setTitle('AB');
    void session.flush();
    expect(savedTitles()).toEqual(['AB']);
  });

  it('does not lose an edit made while the previous save is running', async () => {
    const { session, persist, setTitle, savedTitles, saveState } = setup();
    let finishFirst: () => void = () => undefined;
    persist.mockImplementationOnce(
      (quote) =>
        new Promise((resolve) => {
          finishFirst = () => {
            resolve(quote);
          };
        }),
    );
    setTitle('AB');
    const flushed = session.flush();
    setTitle('ABC');
    finishFirst();
    expect(await flushed).toBe(true);
    expect(savedTitles()).toEqual(['AB', 'ABC']);
    expect(saveState()).toBe('saved');
  });

  it('saves again when an edit is undone while its save is running', async () => {
    const { session, setTitle, savedTitles, saveState } = setup();
    setTitle('AB');
    const flushed = session.flush();
    session.undo();
    await flushed;
    await vi.runAllTimersAsync();
    expect(savedTitles()).toEqual(['AB', 'A']);
    expect(saveState()).toBe('saved');
  });

  it('keeps the edits after a failure and can try again', async () => {
    const { session, persist, setTitle, title } = setup();
    persist.mockRejectedValueOnce(new Error('Quota exceeded'));
    setTitle('AB');
    expect(await session.flush()).toBe(false);
    expect(session.store.getState().save).toEqual({ kind: 'failed', reason: 'Quota exceeded' });
    expect(title()).toBe('AB');
    expect(await session.flush()).toBe(true);
    expect(session.store.getState().save.kind).toBe('saved');
  });

  it('has nothing to save without a change', async () => {
    const { session, persist } = setup();
    session.edit((quote) => quote);
    expect(await session.flush()).toBe(true);
    expect(persist).not.toHaveBeenCalled();
    expect(session.store.getState().past).toEqual([]);
  });
});

describe('undo and redo', () => {
  it('treats continuous typing in one field as a single step', () => {
    const { session, setTitle, title } = setup();
    setTitle('AB', 'title');
    setTitle('ABC', 'title');
    vi.advanceTimersByTime(2_000);
    setTitle('ABCD', 'title');
    session.undo();
    expect(title()).toBe('ABC');
    session.undo();
    expect(title()).toBe('A');
    session.undo();
    expect(title()).toBe('A');
  });

  it('keeps edits of different fields apart', () => {
    const { session, setTitle, title } = setup();
    setTitle('AB', 'title');
    session.edit((quote) => ({ ...quote, notes: 'x' }), 'notes');
    setTitle('ABC', 'title');
    session.undo();
    expect(title()).toBe('AB');
  });

  it('redoes until something new is typed', () => {
    const { session, setTitle, title } = setup();
    setTitle('B');
    setTitle('C');
    session.undo();
    session.undo();
    session.redo();
    expect(title()).toBe('B');
    setTitle('D');
    session.redo();
    expect(title()).toBe('D');
  });

  it('saves an undone change as well', async () => {
    const { session, setTitle, savedTitles } = setup();
    setTitle('B');
    await session.flush();
    session.undo();
    await session.flush();
    expect(savedTitles()).toEqual(['B', 'A']);
  });
});

describe('adopting changes from another tab', () => {
  it('leaves the undo history alone when the stored version is our own', async () => {
    const { session, persist, setTitle, title } = setup();
    const updatedAt = '2026-02-01T00:00:00.000Z';
    persist.mockImplementation((quote) => Promise.resolve({ ...quote, updatedAt }));
    setTitle('B');
    await session.flush();
    session.adopt({ ...session.store.getState().quote, updatedAt });
    session.undo();
    expect(title()).toBe('A');
  });

  it('happens only without unsaved edits', async () => {
    const { session, setTitle, title } = setup();
    session.adopt(buildQuote({ title: 'Other tab', updatedAt: '2026-02-01T00:00:00.000Z' }));
    expect(title()).toBe('Other tab');
    setTitle('Mine');
    session.adopt(buildQuote({ title: 'Too late', updatedAt: '2026-02-02T00:00:00.000Z' }));
    expect(title()).toBe('Mine');
    await session.flush();
  });
});
