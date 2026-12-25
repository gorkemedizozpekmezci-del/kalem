import { createStore } from 'zustand/vanilla';
import type { Quote } from '../../domain/quote';

const SAVE_DELAY_MS = 600;
/** Typing in one field becomes one undo step unless the author pauses for this long. */
const COALESCE_MS = 1_500;
const MAX_UNDO_STEPS = 200;

export type SaveState =
  | { kind: 'saved' }
  | { kind: 'pending' }
  /** The edits are still on screen and the next edit or `flush` tries again. */
  | { kind: 'failed'; reason: string };

export interface SessionState {
  quote: Quote;
  past: Quote[];
  future: Quote[];
  save: SaveState;
}

export type Edit = (recipe: (quote: Quote) => Quote, coalesceKey?: string) => void;

/** One draft being edited: undo history plus debounced saving. */
export function createEditSession(initial: Quote, persist: (quote: Quote) => Promise<Quote>) {
  const store = createStore<SessionState>(() => ({
    quote: initial,
    past: [],
    future: [],
    save: { kind: 'saved' },
  }));

  let persisted = initial;
  // Every version this session has stored, to tell them apart from versions of other tabs.
  const ownVersions = new Set([initial.updatedAt]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | undefined;
  let lastEdit: { key: string; at: number } | undefined;

  const isDirty = () => store.getState().quote !== persisted;

  const saveOnce = async () => {
    const snapshot = store.getState().quote;
    try {
      const saved = await persist(snapshot);
      ownVersions.add(saved.updatedAt);
      persisted = snapshot;
      store.setState({ save: { kind: isDirty() ? 'pending' : 'saved' } });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      store.setState({ save: { kind: 'failed', reason } });
    }
  };

  /** Saves everything right away. Resolves to `false` when that did not work. */
  const flush = async (): Promise<boolean> => {
    clearTimeout(timer);
    for (;;) {
      if (inFlight) await inFlight;
      if (!isDirty()) return true;
      inFlight ??= saveOnce().finally(() => {
        inFlight = undefined;
      });
      await inFlight;
      if (store.getState().save.kind === 'failed') return false;
    }
  };

  /** Shows a new version of the quote and schedules saving it. */
  const show = (state: Pick<SessionState, 'quote' | 'past' | 'future'>) => {
    clearTimeout(timer);
    const isPersisted = state.quote === persisted && !inFlight;
    store.setState({ ...state, save: { kind: isPersisted ? 'saved' : 'pending' } });
    if (!isPersisted) timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const edit: Edit = (recipe, coalesceKey) => {
    const { quote, past } = store.getState();
    const next = recipe(quote);
    if (next === quote) return;

    const at = Date.now();
    const continues =
      coalesceKey !== undefined && lastEdit?.key === coalesceKey && at - lastEdit.at < COALESCE_MS;
    lastEdit = coalesceKey === undefined ? undefined : { key: coalesceKey, at };
    show({
      quote: next,
      past: continues ? past : [...past, quote].slice(-MAX_UNDO_STEPS),
      future: [],
    });
  };

  return {
    store,
    edit,
    flush,

    undo: () => {
      const { quote, past, future } = store.getState();
      const previous = past.at(-1);
      if (!previous) return;
      lastEdit = undefined;
      show({ quote: previous, past: past.slice(0, -1), future: [quote, ...future] });
    },

    redo: () => {
      const { quote, past, future } = store.getState();
      const [next, ...rest] = future;
      if (!next) return;
      lastEdit = undefined;
      show({ quote: next, past: [...past, quote], future: rest });
    },

    /** Takes over a version saved by another tab, unless there are unsaved edits here. */
    adopt: (quote: Quote) => {
      if (isDirty() || inFlight || ownVersions.has(quote.updatedAt)) return;
      persisted = quote;
      ownVersions.add(quote.updatedAt);
      lastEdit = undefined;
      store.setState({ quote, past: [], future: [], save: { kind: 'saved' } });
    },
  };
}

export type EditSession = ReturnType<typeof createEditSession>;
