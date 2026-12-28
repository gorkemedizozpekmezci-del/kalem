import { describe, expect, it } from 'vitest';
import { findEntries, indexEntries, type Entry } from './search';

const entry = (group: Entry['group'], label: string, hint?: string): Entry => ({
  ...{ id: `${group}:${label}`, group, icon: 'document', label, run: () => undefined },
  ...(hint !== undefined && { hint }),
});
const ENTRIES = indexEntries([
  entry('actions', 'Yeni teklif'),
  entry('actions', 'Yedek al'),
  entry('quotes', 'İnci Pastanesi web sitesi', 'TKL-2026-001 · Işık Ltd.'),
  entry('quotes', 'Sipariş uygulaması', 'TKL-2026-002 · Çınar Kahve'),
  entry('clients', 'Çınar Kahve', 'Mert Doğan'),
  entry('catalog', 'Yeni sayfa tasarımı', '₺1.000,00'),
  ...Array.from({ length: 20 }, (_, index) => entry('templates', `Şablon ${index}`)),
]);
const labels = (query: string) =>
  findEntries(ENTRIES, query).map(({ group, entries }) => [
    group,
    ...entries.map(({ label }) => label),
  ]);

describe('findEntries', () => {
  it('starts with the actions and the latest quotes', () => {
    expect(labels(' ')).toEqual([
      ['actions', 'Yeni teklif', 'Yedek al'],
      ['quotes', 'İnci Pastanesi web sitesi', 'Sipariş uygulaması'],
    ]);
  });

  it.each(['inci', 'İNCİ', 'ıncı', 'isik', '2026-001', 'site inci', 'tkl isik'])(
    'finds a quote by %s',
    (query) => {
      expect(labels(query)).toEqual([['quotes', 'İnci Pastanesi web sitesi']]);
    },
  );

  it('needs every word, but not in one place', () => {
    expect(labels('siparis cinar')).toEqual([['quotes', 'Sipariş uygulaması']]);
    expect(labels('siparis inci')).toEqual([]);
  });

  it('puts the better match first, whatever kind it is', () => {
    expect(labels('çınar')).toEqual([
      ['clients', 'Çınar Kahve'],
      ['quotes', 'Sipariş uygulaması'],
    ]);
    expect(labels('yeni')).toEqual([
      ['actions', 'Yeni teklif'],
      ['catalog', 'Yeni sayfa tasarımı'],
    ]);
    expect(labels('teklif')).toEqual([['actions', 'Yeni teklif']]);
  });

  it('keeps the lists short', () => {
    expect(labels('şablon')[0]).toHaveLength(7);
  });
});
