/**
 * JSON backups. One versioned envelope serves both a whole workspace and a single quote, so there
 * is a single import path. Backups include INTERNAL costs: they are for the author only.
 */
import { z } from 'zod';
import { hasLinks, mergeLinks, NO_LINKS, withoutNumbers } from './client-links';
import { jobSchema, type Job } from './job';
import {
  countEntries,
  findCounterpart,
  LIBRARY_KINDS,
  librarySchemas,
  planLibraryImport,
  type LibraryEntry,
  type SavedClient,
} from './library';
import { groupFamilies, type QuoteFamily } from './lifecycle';
import { migrateBackup, storedQuoteSchema } from './migrate';
import { countersSchema, formatQuoteNumber, mergeCounters, nextQuoteNumber } from './numbering';
import type { Quote } from './quote';
import { hasNoOwnData } from './samples';
import {
  applyChanges,
  settingsSchema,
  withoutOrphans,
  type Workspace,
  type WorkspaceChanges,
} from './workspace';

export const BACKUP_FORMAT = 'kalem-backup';
/** Bump together with the quote `SCHEMA_VERSION`, so older apps can name the real problem. */
export const BACKUP_VERSION = 4;

const envelopeSchema = z.object({ format: z.literal(BACKUP_FORMAT), version: z.int().min(1) });

const commonFields = {
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.iso.datetime(),
  /** For people who open the file: it must not be sent to clients. */
  containsInternalCosts: z.literal(true),
  quotes: z.array(storedQuoteSchema),
  /** Of these quotes. */
  jobs: z.array(jobSchema),
};

const backupSchema = z
  .discriminatedUnion('kind', [
    z.object({
      kind: z.literal('workspace'),
      ...commonFields,
      settings: settingsSchema,
      counters: countersSchema,
      clients: z.array(librarySchemas.clients),
      catalog: z.array(librarySchemas.catalog),
      templates: z.array(librarySchemas.templates),
    }),
    /** One quote with all of its revisions. */
    z.object({ kind: z.literal('quote'), ...commonFields }),
  ])
  .superRefine((backup, ctx) => {
    const { quotes } = backup;
    const ids = new Set<string>();
    const numbers = new Set<string>();
    quotes.forEach((quote, index) => {
      const revisionKey = JSON.stringify([quote.number, quote.revision]);
      if (ids.has(quote.id) || numbers.has(revisionKey)) {
        ctx.addIssue({ code: 'custom', message: 'Duplicate quote', path: ['quotes', index] });
      }
      ids.add(quote.id);
      numbers.add(revisionKey);
    });
    if (new Set(backup.jobs.map((job) => job.id)).size !== backup.jobs.length) {
      ctx.addIssue({ code: 'custom', message: 'Duplicate id', path: ['jobs'] });
    }
    if (backup.kind !== 'workspace') return;
    for (const kind of LIBRARY_KINDS) {
      const entries: LibraryEntry[] = backup[kind];
      if (new Set(entries.map((entry) => entry.id)).size !== entries.length) {
        ctx.addIssue({ code: 'custom', message: 'Duplicate id', path: [kind] });
      }
    }
  });

export type Backup = z.infer<typeof backupSchema>;

export function createWorkspaceBackup(workspace: Workspace, exportedAt: string): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    kind: 'workspace',
    exportedAt,
    containsInternalCosts: true,
    settings: workspace.settings,
    counters: workspace.counters,
    quotes: workspace.quotes,
    jobs: workspace.jobs,
    clients: workspace.clients,
    catalog: workspace.catalog,
    templates: workspace.templates,
  };
}

export function createQuoteBackup(
  family: QuoteFamily,
  jobs: readonly Job[],
  exportedAt: string,
): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    kind: 'quote',
    exportedAt,
    containsInternalCosts: true,
    quotes: [family.current, ...family.previous],
    jobs: jobs.filter((job) => job.id === family.number),
  };
}

export interface BackupIssue {
  /** Number of the offending quote, or `null` when the problem is not inside a quote. */
  quote: string | null;
  /** Dotted path to the field, e.g. `sections.0.items.2.unitPrice`. */
  field: string;
}

export type BackupError =
  | { code: 'not-json' }
  | { code: 'not-kalem' }
  | { code: 'newer-version' }
  | { code: 'invalid'; issues: BackupIssue[] };

export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; error: BackupError };

function describeIssue(path: readonly PropertyKey[], raw: unknown): BackupIssue {
  const [root, index, ...rest] = path;
  if (root !== 'quotes' || typeof index !== 'number') {
    return { quote: null, field: path.map(String).join('.') };
  }
  const named = z
    .object({ quotes: z.array(z.unknown()) })
    .transform(({ quotes }) => quotes[index])
    .pipe(z.object({ number: z.string(), revision: z.int() }))
    .safeParse(raw);
  return {
    quote: named.success ? formatQuoteNumber(named.data) : `#${index + 1}`,
    field: rest.map(String).join('.'),
  };
}

/** All or nothing: a single invalid quote rejects the file, so an import is never half-done. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: 'not-json' } };
  }

  const envelope = envelopeSchema.safeParse(raw);
  if (!envelope.success) return { ok: false, error: { code: 'not-kalem' } };
  if (envelope.data.version > BACKUP_VERSION) {
    return { ok: false, error: { code: 'newer-version' } };
  }

  const result = backupSchema.safeParse(migrateBackup(raw));
  if (result.success) return { ok: true, backup: result.data };
  return {
    ok: false,
    error: {
      code: 'invalid',
      issues: result.error.issues.map((issue) => describeIssue(issue.path, raw)),
    },
  };
}

export interface ImportConflict {
  incoming: QuoteFamily;
  /** Every local family that shares the number or a quote id with the incoming one. */
  local: QuoteFamily[];
}

export interface ImportPlan {
  added: QuoteFamily[];
  /** Already present, revision by revision. Nothing to do. */
  unchanged: QuoteFamily[];
  conflicts: ImportConflict[];
}

type Records = Pick<Workspace, 'quotes' | 'jobs'>;

const isSameQuote = (local: readonly QuoteFamily[], incoming: readonly Quote[]) => {
  const ids = new Set(incoming.map(({ id }) => id));
  return local.some(({ current, previous }) =>
    [current, ...previous].some(({ id }) => ids.has(id)),
  );
};

/**
 * Compares by family rather than by single quote: two devices may both have created an unrelated
 * `TKL-2026-001`, and their revisions must not end up mixed in one history. The job of a quote
 * belongs to it. Files without one, such as all that earlier versions wrote, do not question it.
 */
export function planImport(existing: Records, incoming: Records): ImportPlan {
  const localFamilies = groupFamilies(existing.quotes);
  const localById = new Map(existing.quotes.map((quote) => [quote.id, quote]));
  const localJobs = new Map(existing.jobs.map((job) => [job.id, job]));
  const incomingJobs = new Map(incoming.jobs.map((job) => [job.id, job]));
  const plan: ImportPlan = { added: [], unchanged: [], conflicts: [] };

  for (const family of groupFamilies(incoming.quotes)) {
    const revisions = [family.current, ...family.previous];
    const ids = new Set(revisions.map((quote) => quote.id));
    const local = localFamilies.filter(
      ({ number, current, previous }) =>
        number === family.number || [current, ...previous].some((quote) => ids.has(quote.id)),
    );
    const job = incomingJobs.get(family.number);
    // Both sides went through the schema, which fixes the key order, so strings are comparable.
    const isUnchanged =
      revisions.every(
        (quote) => JSON.stringify(localById.get(quote.id)) === JSON.stringify(quote),
      ) &&
      (!job || JSON.stringify(localJobs.get(job.id)) === JSON.stringify(job));

    if (local.length === 0) plan.added.push(family);
    else if (isUnchanged) plan.unchanged.push(family);
    else plan.conflicts.push({ incoming: family, local });
  }
  return plan;
}

export type ConflictDecision = 'skip' | 'copy' | 'replace';

export interface ImportSummary {
  added: number;
  copied: number;
  replaced: number;
  skipped: number;
  unchanged: number;
  /** Clients, catalog items and templates together. */
  library: { added: number; replaced: number; kept: number };
  /** Clients that were here and only got links to quotes from the file. */
  linked: number;
}

/**
 * Turns a backup and the author's decisions (by incoming quote number) into one atomic change.
 * A conflict without a decision is skipped, so nothing is ever overwritten by default.
 */
export function resolveImport(
  workspace: Workspace,
  backup: Backup,
  decisions: ReadonlyMap<string, ConflictDecision>,
  context: { newId: () => string; year: number; replaceLibrary?: boolean },
): { changes: WorkspaceChanges; summary: ImportSummary } {
  const plan = planImport(workspace, backup);
  const restoresSettings = backup.kind === 'workspace' && hasNoOwnData(workspace);
  const settings = restoresSettings ? backup.settings : workspace.settings;

  let counters =
    backup.kind === 'workspace'
      ? mergeCounters(workspace.counters, backup.counters)
      : workspace.counters;
  const numbersInUse = new Set([...workspace.quotes, ...backup.quotes].map(({ number }) => number));

  const put = plan.added.flatMap(({ current, previous }) => [current, ...previous]);
  const incomingJobs = new Map(backup.jobs.map((job) => [job.id, job]));
  /** `number` is that of the file, `id` the one the quote gets here. */
  const takeJob = (number: string, id = number) => {
    const job = incomingJobs.get(number);
    return job ? [{ ...job, id }] : [];
  };
  const jobs = plan.added.flatMap(({ number }) => takeJob(number));
  const deleteJobIds: string[] = [];
  const deleteIds = new Set<string>();
  /** What the quotes of the file are called here. Those that were not taken have no entry. */
  const numberHere = new Map(
    [...plan.added, ...plan.unchanged].map(({ number }) => [number, number]),
  );
  /** The number now belongs to another quote than before. */
  const reassigned = new Set<string>();
  const summary: ImportSummary = {
    added: plan.added.length,
    copied: 0,
    replaced: 0,
    skipped: 0,
    unchanged: plan.unchanged.length,
    library: { added: 0, replaced: 0, kept: 0 },
    linked: 0,
  };

  for (const { incoming, local } of plan.conflicts) {
    const revisions = [incoming.current, ...incoming.previous];
    switch (decisions.get(incoming.number) ?? 'skip') {
      case 'skip':
        // Links in the file may be about another quote that only has the same number.
        if (isSameQuote(local, revisions)) numberHere.set(incoming.number, incoming.number);
        summary.skipped += 1;
        break;
      case 'replace':
        for (const { current, previous } of local) {
          for (const quote of [current, ...previous]) deleteIds.add(quote.id);
        }
        put.push(...revisions);
        // Without a job in the file, payments that were noted here stay, unless they were for
        // another quote that only had the same number.
        if (!isSameQuote(local, revisions)) {
          deleteJobIds.push(incoming.number);
          reassigned.add(incoming.number);
        }
        numberHere.set(incoming.number, incoming.number);
        jobs.push(...takeJob(incoming.number));
        summary.replaced += 1;
        break;
      case 'copy': {
        const next = nextQuoteNumber({
          prefix: settings.numberPrefix,
          year: context.year,
          counters,
          numbersInUse,
        });
        counters = next.counters;
        numbersInUse.add(next.number);
        put.push(
          ...revisions.map((quote) => ({ ...quote, id: context.newId(), number: next.number })),
        );
        jobs.push(...takeJob(incoming.number, next.number));
        numberHere.set(incoming.number, next.number);
        summary.copied += 1;
        break;
      }
    }
  }

  const changes: WorkspaceChanges = {
    deleteIds: [...deleteIds],
    put,
    jobs: { deleteIds: deleteJobIds, put: jobs },
    settings,
    counters,
  };
  // Everything that will be here is in this file, so it is as good as a backup made here.
  if (restoresSettings) {
    changes.backupReminder = { lastBackupAt: backup.exportedAt, dismissedAt: null };
  }

  const replaces = context.replaceLibrary ?? false;
  if (backup.kind === 'workspace') {
    const { added, different } = planLibraryImport(workspace, backup);
    summary.library = {
      added: countEntries(added),
      replaced: replaces ? countEntries(different) : 0,
      kept: replaces ? 0 : countEntries(different),
    };
    // Links are merged below; those of the file have to be translated first.
    const localLinks = new Map(workspace.clients.map((client) => [client.id, client]));
    const withLocalLinks = (client: SavedClient) => {
      const { linkedNumbers, excludedNumbers } = localLinks.get(client.id) ?? NO_LINKS;
      return { ...client, linkedNumbers, excludedNumbers };
    };
    changes.clients = {
      put: [...added.clients, ...(replaces ? different.clients : [])].map(withLocalLinks),
    };
    changes.catalog = { put: [...added.catalog, ...(replaces ? different.catalog : [])] };
    changes.templates = { put: [...added.templates, ...(replaces ? different.templates : [])] };
  }

  const before = applyChanges(workspace, changes).clients;
  const translate = (numbers: readonly string[]) =>
    numbers.flatMap((number) => numberHere.get(number) ?? []);
  const incomingLinks = (backup.kind === 'workspace' ? backup.clients : [])
    .filter(hasLinks)
    .flatMap((client) => {
      const counterpart = findCounterpart(before, client);
      if (!counterpart) return [];
      const linkedNumbers = translate(client.linkedNumbers);
      const excludedNumbers = translate(client.excludedNumbers);
      return [{ clientId: counterpart.id, links: { linkedNumbers, excludedNumbers } }];
    });
  const cleaned = withoutNumbers(before, reassigned);
  const merged = mergeLinks(cleaned, incomingLinks, replaces);
  const changed = merged.filter((client, index) => client !== before[index]);
  if (changed.length > 0) {
    const put = changes.clients?.put ?? [];
    const putIds = new Set(put.map(({ id }) => id));
    const changedIds = new Set(changed.map(({ id }) => id));
    summary.linked = merged.filter(
      (client, index) => client !== cleaned[index] && !putIds.has(client.id),
    ).length;
    changes.clients = { put: [...put.filter(({ id }) => !changedIds.has(id)), ...changed] };
  }
  return { changes: withoutOrphans(workspace, changes), summary };
}
