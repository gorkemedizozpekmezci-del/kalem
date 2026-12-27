import { z } from 'zod';
import { rateInputsSchema } from './hourly-rate';
import type { Job } from './job';
import { EMPTY_LIBRARY, isLibraryEmpty, type Library } from './library';
import { DEFAULT_NUMBER_PREFIX, numberPrefixSchema, type Counters } from './numbering';
import { DEFAULT_PROFILE, profileSchema } from './profile';
import { languageSchema, quantityMilliSchema, type Quote } from './quote';

/** Hints for a better quote. A muted one is not shown again. */
const coachSchema = z.object({
  isEnabled: z.boolean(),
  mutedRules: z.array(z.string().max(64)).max(100),
});
const DEFAULT_COACH: z.infer<typeof coachSchema> = { isEnabled: true, mutedRules: [] };

/** Hours in a working day, in thousandths. */
const DEFAULT_WORKDAY_MILLI = 8_000;

/**
 * Whatever is added here needs a default: settings that do not fit are replaced as a whole, and
 * with them the sender profile.
 */
export const settingsSchema = z.object({
  /** `null` follows the browser language. */
  uiLanguage: languageSchema.nullable(),
  numberPrefix: numberPrefixSchema,
  // Added later: settings and backups without a profile stay readable.
  profile: profileSchema.default(DEFAULT_PROFILE),
  // Added in v4. None of these is worth losing the rest for.
  coach: coachSchema.default(DEFAULT_COACH).catch(DEFAULT_COACH),
  workdayMilli: quantityMilliSchema
    .min(1_000)
    .max(24_000)
    .default(DEFAULT_WORKDAY_MILLI)
    .catch(DEFAULT_WORKDAY_MILLI),
  /** INTERNAL. `null` until the calculator was used. */
  hourlyRate: rateInputsSchema.nullable().default(null).catch(null),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: null,
  numberPrefix: DEFAULT_NUMBER_PREFIX,
  profile: DEFAULT_PROFILE,
  coach: DEFAULT_COACH,
  workdayMilli: DEFAULT_WORKDAY_MILLI,
  hourlyRate: null,
};

/** Everything the app persists. */
export interface Workspace extends Library {
  quotes: Quote[];
  /** At most one per quote number. */
  jobs: Job[];
  settings: Settings;
  counters: Counters;
}

export const EMPTY_WORKSPACE: Workspace = {
  quotes: [],
  jobs: [],
  settings: DEFAULT_SETTINGS,
  counters: {},
  ...EMPTY_LIBRARY,
};

export const isWorkspaceEmpty = (workspace: Workspace) =>
  workspace.quotes.length === 0 && isLibraryEmpty(workspace);

export interface RecordChanges<T> {
  deleteIds?: string[];
  put?: T[];
}

/**
 * A set of writes that is applied completely or not at all. Deletions happen first. Changes to
 * quotes are at the top level.
 */
export interface WorkspaceChanges extends RecordChanges<Quote> {
  jobs?: RecordChanges<Job>;
  clients?: RecordChanges<Library['clients'][number]>;
  catalog?: RecordChanges<Library['catalog'][number]>;
  templates?: RecordChanges<Library['templates'][number]>;
  settings?: Settings;
  counters?: Counters;
}

function applyTo<T extends { id: string }>(
  records: T[],
  { deleteIds = [], put = [] }: RecordChanges<T> = {},
): T[] {
  if (deleteIds.length === 0 && put.length === 0) return records;
  const gone = new Set([...deleteIds, ...put.map(({ id }) => id)]);
  return [...records.filter(({ id }) => !gone.has(id)), ...put];
}

export function applyChanges(workspace: Workspace, changes: WorkspaceChanges): Workspace {
  return {
    quotes: applyTo(workspace.quotes, changes),
    jobs: applyTo(workspace.jobs, changes.jobs),
    clients: applyTo(workspace.clients, changes.clients),
    catalog: applyTo(workspace.catalog, changes.catalog),
    templates: applyTo(workspace.templates, changes.templates),
    settings: changes.settings ?? workspace.settings,
    counters: changes.counters ?? workspace.counters,
  };
}

/**
 * Takes the job along when a quote is deleted, whichever way that happens, and adds none without a
 * quote. A job that had no quote before stays: its quote may be stored, but not readable.
 */
export function withoutOrphans(workspace: Workspace, changes: WorkspaceChanges): WorkspaceChanges {
  const numbersOf = ({ quotes }: Workspace) => new Set(quotes.map(({ number }) => number));
  const before = numbersOf(workspace);
  const after = numbersOf(applyChanges(workspace, changes));
  const { deleteIds = [], put = [] } = changes.jobs ?? {};
  const orphans = workspace.jobs
    .map(({ id }) => id)
    .filter((id) => before.has(id) && !after.has(id));
  const kept = put.filter(({ id }) => after.has(id));
  if (orphans.length === 0 && kept.length === put.length) return changes;
  return {
    ...changes,
    jobs: { deleteIds: [...new Set([...deleteIds, ...orphans])], put: kept },
  };
}
