import { createStore } from 'zustand/vanilla';
import {
  resolveImport,
  type Backup,
  type ConflictDecision,
  type ImportSummary,
} from '../../domain/backup';
import { toLocalIsoDate } from '../../domain/dates';
import {
  changeStatus,
  createQuote,
  createRevision,
  duplicateQuote,
  groupFamilies,
  updateDraft,
  type QuoteFamily,
  type Stamp,
} from '../../domain/lifecycle';
import {
  librarySchemas,
  type CatalogItem,
  type CatalogValues,
  type SavedClient,
  type SavedTemplate,
} from '../../domain/library';
import { nextQuoteNumber } from '../../domain/numbering';
import {
  isJobEmpty,
  type Actual,
  type Job,
  type Payment,
  type UnplannedWork,
} from '../../domain/job';
import { putUnplanned, removeUnplanned, setActual, setCompleted } from '../../domain/actuals';
import { addPayment, changePaymentDate, markPaid, removePayment } from '../../domain/payments';
import type { Language, Party, Quote, QuoteStatus } from '../../domain/quote';
import { applyReply, familyOf, type MatchedReply } from '../../domain/reply';
import { addSamples, removeSamples } from '../../domain/samples';
import { applySavedTemplate, type TemplateValues } from '../../domain/saved-template';
import { applyTemplate, type TemplateId } from '../../domain/templates';
import {
  applyChanges,
  EMPTY_WORKSPACE,
  withoutOrphans,
  type Settings,
  type Workspace,
  type WorkspaceChanges,
} from '../../domain/workspace';
import type { WorkspaceRepository } from '../../storage/repository';

export interface WorkspaceState extends Workspace {
  /** `blocked`: an older version of the app is open in another tab and has to be closed first. */
  phase: 'loading' | 'blocked' | 'ready' | 'failed';
  /** A newer version of the app took over in another tab; this one has to be reloaded. */
  isOutdated: boolean;
  unreadableCount: number;
}

export interface WorkspaceDependencies {
  repository: WorkspaceRepository;
  now: () => Date;
  newId: () => string;
}

/**
 * In-memory view of the workspace. Every action saves first and updates the state afterwards, so
 * the screen never shows something that was not stored. Actions run one at a time: two quick
 * clicks on "new quote" must not compute the same number.
 */
export function createWorkspace({ repository, now, newId }: WorkspaceDependencies) {
  const store = createStore<WorkspaceState>(() => ({
    ...EMPTY_WORKSPACE,
    phase: 'loading',
    isOutdated: false,
    unreadableCount: 0,
  }));

  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  };

  /** Computes changes from the latest state, saves them, then shows them. */
  const mutate = <T>(compute: (state: Workspace) => { changes: WorkspaceChanges; result: T }) =>
    enqueue(async () => {
      const state = store.getState();
      if (state.phase !== 'ready') throw new Error('The workspace is not loaded');
      const { changes: wanted, result } = compute(state);
      const changes = withoutOrphans(state, wanted);
      await repository.commit(changes);
      store.setState((current) => applyChanges(current, changes));
      return result;
    });

  const createStamp = (): Stamp => {
    const date = now();
    return { id: newId(), now: date.toISOString(), today: toLocalIsoDate(date) };
  };

  const requireFamily = (state: Workspace, number: string): QuoteFamily => {
    const family = groupFamilies(state.quotes).find((candidate) => candidate.number === number);
    if (!family) throw new Error(`Quote ${number} does not exist`);
    return family;
  };

  const jobOf = (state: Workspace, number: string) => state.jobs.find(({ id }) => id === number);
  const requireJob = (state: Workspace, number: string): Job => {
    const job = jobOf(state, number);
    if (!job) throw new Error(`Nothing is noted about ${number}`);
    return job;
  };
  /** A job without anything in it is no record worth keeping. */
  const putJob = (job: Job): WorkspaceChanges => ({
    jobs: isJobEmpty(job) ? { deleteIds: [job.id] } : { put: [job] },
  });

  const allocateNumber = (state: Workspace) =>
    nextQuoteNumber({
      prefix: state.settings.numberPrefix,
      year: now().getFullYear(),
      counters: state.counters,
      numbersInUse: state.quotes.map((quote) => quote.number),
    });

  const load = () =>
    enqueue(async () => {
      try {
        const loaded = await repository.load(() => {
          store.setState({ phase: 'blocked' });
        });
        store.setState({ ...loaded, phase: 'ready' });
      } catch (error) {
        store.setState({ phase: 'failed' });
        throw error;
      }
    });

  return {
    store,
    load,

    /** Keeps this tab in step with changes made in other tabs. */
    followExternalChanges: () => {
      const unsubscribe = [
        repository.onExternalChange(() => {
          load().catch(() => undefined); // `phase` already reports the failure.
        }),
        repository.onOutdated(() => {
          store.setState({ isOutdated: true });
        }),
      ];
      return () => {
        for (const stop of unsubscribe) stop();
      };
    },

    create: (language: Language, template: TemplateId | null = null): Promise<Quote> =>
      mutate((state) => {
        const { number, counters } = allocateNumber(state);
        const { profile } = state.settings;
        const blank = createQuote(number, language, profile, createStamp());
        const quote = template ? applyTemplate(blank, template, profile.taxRateBps) : blank;
        return { changes: { put: [quote], counters }, result: quote };
      }),

    /** Starts from one of the author's own templates, which also decides the language. */
    createFromSaved: (templateId: string): Promise<Quote> =>
      mutate((state) => {
        const template = state.templates.find(({ id }) => id === templateId);
        if (!template) throw new Error('This template does not exist any more');
        const { number, counters } = allocateNumber(state);
        const blank = createQuote(number, template.language, state.settings.profile, createStamp());
        const quote = applySavedTemplate(blank, template);
        return { changes: { put: [quote], counters }, result: quote };
      }),

    duplicate: (id: string): Promise<Quote> =>
      mutate((state) => {
        const source = state.quotes.find((quote) => quote.id === id);
        if (!source) throw new Error(`Quote ${id} does not exist`);
        const { number, counters } = allocateNumber(state);
        const quote = duplicateQuote(source, number, createStamp());
        return { changes: { put: [quote], counters }, result: quote };
      }),

    revise: (number: string): Promise<Quote> =>
      mutate((state) => {
        const quote = createRevision(requireFamily(state, number), createStamp());
        return { changes: { put: [quote] }, result: quote };
      }),

    /** Opens a new revision with what was agreed. Fails when there is a newer one by now. */
    reviseWith: (quoteId: string, change: (draft: Quote) => Quote): Promise<Quote> =>
      mutate((state) => {
        const family = familyOf(state.quotes, quoteId);
        if (family?.current.id !== quoteId) throw new Error('This quote was changed meanwhile');
        const quote = change(createRevision(family, createStamp()));
        return { changes: { put: [quote] }, result: quote };
      }),

    /** `packageId` is the package that was approved, in a quote that has them. */
    setStatus: (
      number: string,
      status: QuoteStatus,
      packageId: string | null = null,
    ): Promise<Quote> =>
      mutate((state) => {
        const quote = changeStatus(requireFamily(state, number), status, createStamp(), packageId);
        return { changes: { put: [quote] }, result: quote };
      }),

    /** Approves the quote or opens a new revision. Fails when the reply is out of date by now. */
    applyReply: (reply: MatchedReply): Promise<Quote> =>
      mutate((state) => {
        const family = familyOf(state.quotes, reply.quoteId);
        if (!family) throw new Error('This quote does not exist any more');
        const quote = applyReply(reply, family, createStamp());
        return { changes: { put: [quote] }, result: quote };
      }),

    /** Stores edited content. Fails when the quote was sent or deleted in the meantime. */
    saveDraft: (edited: Quote): Promise<Quote> =>
      mutate((state) => {
        const family = requireFamily(state, edited.number);
        const quote = updateDraft(family, edited, now().toISOString());
        return { changes: { put: [quote] }, result: quote };
      }),

    /** Deletes the quote with all of its revisions. */
    remove: (number: string): Promise<void> =>
      mutate((state) => {
        const { current, previous } = requireFamily(state, number);
        const deleteIds = [current, ...previous].map((quote) => quote.id);
        return { changes: { deleteIds }, result: undefined };
      }),

    /** Drops an unfinished revision, which makes the previous one current again. */
    discardRevision: (number: string): Promise<void> =>
      mutate((state) => {
        const { current, previous } = requireFamily(state, number);
        if (current.status !== 'draft' || previous.length === 0) {
          throw new Error('Only a draft revision can be discarded');
        }
        return { changes: { deleteIds: [current.id] }, result: undefined };
      }),

    /** Notes that a row of the payments was paid today. */
    markPaid: (number: string, rowKey: string): Promise<void> =>
      mutate((state) => {
        const family = requireFamily(state, number);
        const job = markPaid(family, jobOf(state, number), rowKey, createStamp());
        return { changes: putJob(job), result: undefined };
      }),

    changePaymentDate: (number: string, paymentId: string, paidOn: string): Promise<void> =>
      mutate((state) => {
        const job = requireJob(state, number);
        const changed = changePaymentDate(job, paymentId, paidOn, now().toISOString());
        return { changes: putJob(changed), result: undefined };
      }),

    removePayment: (number: string, paymentId: string): Promise<void> =>
      mutate((state) => {
        const job = removePayment(requireJob(state, number), paymentId, now().toISOString());
        return { changes: putJob(job), result: undefined };
      }),

    /** Takes back that a payment was removed. */
    restorePayment: (number: string, payment: Payment): Promise<void> =>
      mutate((state) => {
        requireFamily(state, number);
        const job = addPayment(number, jobOf(state, number), payment, now().toISOString());
        return { changes: putJob(job), result: undefined };
      }),

    /** INTERNAL. What a line of the quote really took. */
    setActual: (
      number: string,
      itemId: string,
      patch: Partial<Omit<Actual, 'itemId'>>,
    ): Promise<void> =>
      mutate((state) => {
        requireFamily(state, number);
        const job = setActual(number, jobOf(state, number), itemId, patch, now().toISOString());
        return { changes: putJob(job), result: undefined };
      }),

    /** INTERNAL. Adds work that was not planned, or replaces the entry with this id. */
    putUnplanned: (number: string, entry: UnplannedWork): Promise<void> =>
      mutate((state) => {
        requireFamily(state, number);
        const job = putUnplanned(number, jobOf(state, number), entry, now().toISOString());
        return { changes: putJob(job), result: undefined };
      }),

    removeUnplanned: (number: string, id: string): Promise<void> =>
      mutate((state) => {
        const job = removeUnplanned(requireJob(state, number), id, now().toISOString());
        return { changes: putJob(job), result: undefined };
      }),

    /** `null` when the work goes on after all. */
    setCompleted: (number: string, completedOn: string | null): Promise<void> =>
      mutate((state) => {
        requireFamily(state, number);
        const job = setCompleted(number, jobOf(state, number), completedOn, now().toISOString());
        return { changes: putJob(job), result: undefined };
      }),

    updateSettings: (patch: Partial<Settings>): Promise<void> =>
      mutate((state) => ({
        changes: { settings: { ...state.settings, ...patch } },
        result: undefined,
      })),

    /** Adds a client, or replaces the one with this id. */
    saveClient: (party: Party, id: string = newId()): Promise<SavedClient> =>
      mutate(() => {
        const client = librarySchemas.clients.parse({ id, party, updatedAt: now().toISOString() });
        return { changes: { clients: { put: [client] } }, result: client };
      }),

    removeClient: (id: string): Promise<void> =>
      mutate(() => ({ changes: { clients: { deleteIds: [id] } }, result: undefined })),

    /** Adds a catalog item, or replaces the one with this id. */
    saveCatalogItem: (values: CatalogValues, id: string = newId()): Promise<CatalogItem> =>
      mutate(() => {
        const item = librarySchemas.catalog.parse({
          ...values,
          id,
          updatedAt: now().toISOString(),
        });
        return { changes: { catalog: { put: [item] } }, result: item };
      }),

    removeCatalogItem: (id: string): Promise<void> =>
      mutate(() => ({ changes: { catalog: { deleteIds: [id] } }, result: undefined })),

    /** Adds a template, or replaces the one with this id. */
    saveTemplate: (values: TemplateValues, id: string = newId()): Promise<SavedTemplate> =>
      mutate(() => {
        const template = librarySchemas.templates.parse({
          ...values,
          id,
          updatedAt: now().toISOString(),
        });
        return { changes: { templates: { put: [template] } }, result: template };
      }),

    removeTemplate: (id: string): Promise<void> =>
      mutate(() => ({ changes: { templates: { deleteIds: [id] } }, result: undefined })),

    /** Adds invented quotes, clients and catalog items in this language. */
    addSamples: (language: Language): Promise<void> =>
      mutate((state) => ({ changes: addSamples(state, language, now()), result: undefined })),

    /** Removes the samples that are as they were added, and those with these ids. */
    removeSamples: (alsoIds: ReadonlySet<string>): Promise<void> =>
      mutate((state) => ({ changes: removeSamples(state, alsoIds), result: undefined })),

    importBackup: (
      backup: Backup,
      decisions: ReadonlyMap<string, ConflictDecision>,
      replaceLibrary = false,
    ): Promise<ImportSummary> =>
      mutate((state) => {
        const { changes, summary } = resolveImport(state, backup, decisions, {
          newId,
          year: now().getFullYear(),
          replaceLibrary,
        });
        return { changes, result: summary };
      }),
  };
}

export type WorkspaceApi = ReturnType<typeof createWorkspace>;
