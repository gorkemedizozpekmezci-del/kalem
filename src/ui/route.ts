import { useSyncExternalStore } from 'react';

export type Route = { page: 'list' } | { page: 'quote'; id: string };

/** Routes live in the URL hash, so the app works from any static host without server rules. */
export function parseRoute(hash: string): Route {
  const id = /^#\/quote\/([^/]+)$/.exec(hash)?.[1];
  if (id === undefined) return { page: 'list' };
  try {
    return { page: 'quote', id: decodeURIComponent(id) };
  } catch {
    return { page: 'list' }; // Malformed percent encoding.
  }
}

export const LIST_HREF = '#/';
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
