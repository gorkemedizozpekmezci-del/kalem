import { describe, expect, it } from 'vitest';
import { compareHref, LIST_HREF, OVERVIEW_HREF, parseRoute, quoteHref } from './route';

describe('parseRoute', () => {
  it('reads back quote links, whatever the id contains', () => {
    expect(parseRoute(quoteHref('a/b ş?'))).toEqual({ page: 'quote', id: 'a/b ş?' });
  });

  it('reads back the links of the other pages', () => {
    expect(parseRoute(compareHref('a/b', 'c?'))).toEqual({
      page: 'compare',
      beforeId: 'a/b',
      afterId: 'c?',
    });
    expect(parseRoute(OVERVIEW_HREF)).toEqual({ page: 'overview' });
  });

  it.each([
    '',
    LIST_HREF,
    '#/quote/a/b',
    '#/compare/a',
    '#/compare/a/',
    '#/compare/a/b/c',
    '#/quote/',
    '#/quote/%E0%A4%A',
    '#/other',
  ])('shows the list for %j', (hash) => {
    expect(parseRoute(hash)).toEqual({ page: 'list' });
  });
});
