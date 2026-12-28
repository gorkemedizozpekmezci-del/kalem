import { create } from 'zustand';
import { statusSchema, type QuoteStatus } from '../../domain/quote';

export type Filter = 'all' | QuoteStatus | 'expired';
export const FILTERS: Filter[] = ['all', ...statusSchema.options, 'expired'];

/** Outlives the page, so that the list looks the same after a visit to the editor. */
export const useListView = create<{
  filter: Filter;
  search: string;
  selectedNumber: string | null;
}>(() => ({ filter: 'all', search: '', selectedNumber: null }));

/** Selects a quote, and makes sure that no filter hides it. */
export function showInList(number: string) {
  useListView.setState({ filter: 'all', search: '', selectedNumber: number });
}
