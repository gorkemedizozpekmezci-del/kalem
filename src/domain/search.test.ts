import { describe, expect, it } from 'vitest';
import { foldForSearch } from './search';

describe('foldForSearch', () => {
  it.each([
    ['İnci', 'inci'],
    ['IŞIK', 'ışık'],
    ['İnşaat Çözümleri', 'insaat cozumleri'],
    ['INVOICE', 'invoice'],
    ['Café', 'CAFE'],
  ])('matches %s with %s', (a, b) => {
    expect(foldForSearch(a)).toBe(foldForSearch(b));
  });
});
