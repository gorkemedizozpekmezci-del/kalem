import { z } from 'zod';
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
export interface Workspace {
  quotes: Quote[];
  settings: Settings;
  counters: Counters;
}

/** A set of writes that is applied completely or not at all. Deletions happen first. */
export interface WorkspaceChanges {
  deleteIds?: string[];
  put?: Quote[];
  settings?: Settings;
  counters?: Counters;
}

export function applyChanges(workspace: Workspace, changes: WorkspaceChanges): Workspace {
  const put = changes.put ?? [];
  const gone = new Set([...(changes.deleteIds ?? []), ...put.map((quote) => quote.id)]);
  return {
    quotes: [...workspace.quotes.filter((quote) => !gone.has(quote.id)), ...put],
    settings: changes.settings ?? workspace.settings,
    counters: changes.counters ?? workspace.counters,
  };
}
