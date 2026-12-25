import { z } from 'zod';
import { EMPTY_LIBRARY, isLibraryEmpty, type Library } from './library';
import { DEFAULT_NUMBER_PREFIX, numberPrefixSchema, type Counters } from './numbering';
import { DEFAULT_PROFILE, profileSchema } from './profile';
import { languageSchema, type Quote } from './quote';

export const settingsSchema = z.object({
  /** `null` follows the browser language. */
  uiLanguage: languageSchema.nullable(),
  numberPrefix: numberPrefixSchema,
  // Added later: settings and backups without a profile stay readable.
  profile: profileSchema.default(DEFAULT_PROFILE),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  uiLanguage: null,
  numberPrefix: DEFAULT_NUMBER_PREFIX,
  profile: DEFAULT_PROFILE,
};

/** Everything the app persists. */
export interface Workspace extends Library {
  quotes: Quote[];
  settings: Settings;
  counters: Counters;
}

export const EMPTY_WORKSPACE: Workspace = {
  quotes: [],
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
    clients: applyTo(workspace.clients, changes.clients),
    catalog: applyTo(workspace.catalog, changes.catalog),
    templates: applyTo(workspace.templates, changes.templates),
    settings: changes.settings ?? workspace.settings,
    counters: changes.counters ?? workspace.counters,
  };
}
