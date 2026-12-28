import { useSyncExternalStore } from 'react';

export const LIBRARY_TABS = ['clients', 'catalog', 'templates', 'rate'] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number];

export type Route =
  | { page: 'list' }
  | { page: 'quote' | 'client'; id: string }
  | { page: 'compare'; beforeId: string; afterId: string }
  | { page: 'payments' | 'job'; number: string }
  | { page: 'library'; tab: LibraryTab }
  | { page: 'overview' };

/** Routes live in the URL hash, so the app works from any static host without server rules. */
export function parseRoute(hash: string): Route {
  const tab = LIBRARY_TABS.find((candidate) => hash === libraryHref(candidate));
  if (tab) return { page: 'library', tab };
  if (hash === OVERVIEW_HREF) return { page: 'overview' };
  const [, page, ...ids] = hash.split('/');
  if (ids.length === 0 || ids.includes('')) return { page: 'list' };
  try {
    const [id = '', afterId, ...rest] = ids.map(decodeURIComponent);
    if ((page === 'quote' || page === 'client') && afterId === undefined) return { page, id };
    if ((page === 'payments' || page === 'job') && afterId === undefined) {
      return { page, number: id };
    }
    if (page === 'compare' && afterId !== undefined && rest.length === 0) {
      return { page, beforeId: id, afterId };
    }
  } catch {
    // Malformed percent encoding.
  }
  return { page: 'list' };
}

export const LIST_HREF = '#/';
export const libraryHref = (tab: LibraryTab) => `#/library/${tab}`;
export const OVERVIEW_HREF = '#/overview';
export const compareHref = (beforeId: string, afterId: string) =>
  `#/compare/${encodeURIComponent(beforeId)}/${encodeURIComponent(afterId)}`;
export const paymentsHref = (number: string) => `#/payments/${encodeURIComponent(number)}`;
export const jobHref = (number: string) => `#/job/${encodeURIComponent(number)}`;
export const clientHref = (id: string) => `#/client/${encodeURIComponent(id)}`;
export const quoteHref = (id: string) => `#/quote/${encodeURIComponent(id)}`;

export function navigate(href: string) {
  window.location.hash = href;
}

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => {
    window.removeEventListener('hashchange', listener);
  };
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash));
}
