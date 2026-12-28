import { foldForSearch } from '../../domain/search';
import type { IconName } from '../../ui/Icon';

/** In the order in which they are shown when they match equally well. */
export const GROUPS = [
  'page',
  'actions',
  'quotes',
  'clients',
  'jobs',
  'catalog',
  'templates',
] as const;
export type Group = (typeof GROUPS)[number];

export interface Entry {
  id: string;
  group: Group;
  icon: IconName;
  label: string;
  /** Next to the label, and searched as well. Never a cost. */
  hint?: string;
  run: () => void;
}

/** With what the search looks at, which is worked out only once. */
export interface IndexedEntry extends Entry {
  title: string;
  text: string;
}

export interface FoundGroup {
  group: Group;
  entries: IndexedEntry[];
}

/** Enough to choose from; a longer list is found faster with another letter. */
const MAX_PER_GROUP = 6;
const MAX_RECENT_QUOTES = 5;

export const indexEntries = (entries: readonly Entry[]): IndexedEntry[] =>
  entries.map((entry) => ({
    ...entry,
    title: foldForSearch(entry.label),
    text: foldForSearch(`${entry.label} ${entry.hint ?? ''}`),
  }));

/** The lower, the better: how early in the label the first word that was typed is. */
function distance({ title }: IndexedEntry, first: string): number {
  if (title.startsWith(first)) return 0;
  if (title.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(first))) return 1;
  return title.includes(first) ? 2 : 3;
}

/**
 * Finds the entries with every word of the query in them. Without a query, these are the actions
 * and the quotes at the top of the list.
 */
export function findEntries(entries: readonly IndexedEntry[], query: string): FoundGroup[] {
  const words = foldForSearch(query).split(/\s+/).filter(Boolean);
  const [first] = words;
  const groups = Map.groupBy(entries, ({ group }) => group);
  const inOrder = GROUPS.map((group) => ({ group, entries: groups.get(group) ?? [] }));
  if (first === undefined) {
    return inOrder
      .filter(({ group }) => group === 'page' || group === 'actions' || group === 'quotes')
      .map(({ group, entries: all }) => ({
        group,
        entries: group === 'quotes' ? all.slice(0, MAX_RECENT_QUOTES) : all,
      }))
      .filter((found) => found.entries.length > 0);
  }
  return inOrder
    .map(({ group, entries: all }) => {
      const matches = all
        .filter(({ text }) => words.every((word) => text.includes(word)))
        .map((entry) => ({ entry, distance: distance(entry, first) }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, MAX_PER_GROUP);
      return {
        group,
        entries: matches.map(({ entry }) => entry),
        best: matches[0]?.distance ?? Infinity,
      };
    })
    .filter((found) => found.entries.length > 0)
    .sort((a, b) => a.best - b.best)
    .map(({ group, entries: found }) => ({ group, entries: found }));
}
