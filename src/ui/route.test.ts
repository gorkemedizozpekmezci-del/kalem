import { describe, expect, it } from 'vitest';
import { LIST_HREF, parseRoute, quoteHref } from './route';

describe('parseRoute', () => {
  it('reads back quote links, whatever the id contains', () => {
    expect(parseRoute(quoteHref('a/b ş?'))).toEqual({ page: 'quote', id: 'a/b ş?' });
  });

  it.each(['', LIST_HREF, '#/quote/', '#/quote/%E0%A4%A', '#/other'])(
    'shows the list for %j',
    (hash) => {
      expect(parseRoute(hash)).toEqual({ page: 'list' });
    },
  );
});
