import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { clientHistories, createClientFinder } from './client-history';
import { linkNumber, linksOfNumber, withLinksOfNumber } from './client-links';
import type { SavedClient } from './library';
import { groupFamilies } from './lifecycle';
import { EMPTY_PARTY } from './profile';
import type { Party, Quote } from './quote';
import { buildClient, buildQuote } from './testing/builders';

const NUMBER = 'TKL-2026-001';
const client = (id: string, party: Partial<Party>, overrides: Partial<SavedClient> = {}) =>
  buildClient({ company: '', ...party }, { id, ...overrides });
const quoteFor = (party: Partial<Party>, overrides: Partial<Quote> = {}) =>
  buildQuote({ number: NUMBER, client: { ...EMPTY_PARTY, ...party }, ...overrides });

/** The id of the client the quote counts for, and why it is suggested to others. */
function find(clients: SavedClient[], quote: Quote) {
  const [family] = groupFamilies([quote]);
  if (!family) throw new Error('No quote');
  const { client: owner, suggestions } = createClientFinder(clients)(family);
  return [
    owner?.id ?? null,
    Object.fromEntries(suggestions.map((entry) => [entry.client.id, entry.reason])),
  ];
}

describe('the client a quote counts for', () => {
  it.each([
    ['ÇINAR KAHVE AŞ', 'Çınar  Kahve A.Ş.'],
    ['istanbul-tasarım', 'İSTANBUL Tasarım'],
    ['Bluefern (Clinics)', 'bluefern clinics'],
  ])('has the same company, however it is written: %s', (company, saved) => {
    expect(find([client('a', { company: saved })], quoteFor({ company }))).toEqual(['a', {}]);
  });

  it('is found by the tax number first, even if another one has the company name', () => {
    const clients = [
      client('name', { company: 'Mavi' }),
      client('tax', { company: 'Mavi Holding', taxNumber: '123 456 7890' }),
    ];
    expect(find(clients, quoteFor({ company: 'Mavi', taxNumber: '1234567890' }))).toEqual([
      'tax',
      {},
    ]);
  });

  it('does not have another tax number, but one that is missing is no contradiction', () => {
    const saved = [client('a', { company: 'Mavi', taxNumber: '1234567890' })];
    expect(find(saved, quoteFor({ company: 'Mavi' }))).toEqual(['a', {}]);
    expect(find(saved, quoteFor({ company: 'Mavi', taxNumber: '9876543210' }))).toEqual([
      null,
      { a: 'company' },
    ]);
  });

  it('is not found by the number that stands for buyers without one', () => {
    const saved = [client('a', { name: 'Ali', taxNumber: '11111111111' })];
    expect(find(saved, quoteFor({ name: 'Ayşe', taxNumber: '11111111111' }))).toEqual([null, {}]);
    const mavi = [client('a', { company: 'Mavi', taxNumber: '11111111111' })];
    expect(find(mavi, quoteFor({ company: 'Mavi', taxNumber: '1234567890' }))).toEqual(['a', {}]);
  });

  it('needs name and email where there is no company', () => {
    const saved = [client('a', { name: 'Ali Işık', email: 'ali@example.com' })];
    const both = { name: 'ALİ IŞIK', email: ' Ali@Example.com ' };
    expect(find(saved, quoteFor(both))).toEqual(['a', {}]);
    expect(find(saved, quoteFor({ ...both, email: '' }))).toEqual([null, { a: 'name' }]);
    expect(find(saved, quoteFor({ ...both, name: '' }))).toEqual([null, { a: 'email' }]);
    expect(find(saved, quoteFor({ ...both, company: 'Mavi' }))).toEqual([null, { a: 'email' }]);
  });

  it('is nobody as long as several fit equally well', () => {
    const clients = [client('a', { company: 'Mavi' }), client('b', { company: 'MAVİ' })];
    const quote = quoteFor({ company: 'Mavi' });
    expect(find(clients, quote)).toEqual([null, { a: 'several', b: 'several' }]);
    const [a, b] = clients as [SavedClient, SavedClient];
    expect(find([{ ...a, excludedNumbers: [NUMBER] }, b], quote)).toEqual(['b', {}]);
  });

  it('is the one the author has chosen, whatever the quote says', () => {
    const clients = [
      client('a', { company: 'Mavi', taxNumber: '1234567890' }),
      client('b', { company: 'Other' }, { linkedNumbers: [NUMBER] }),
    ];
    const quote = quoteFor({ company: 'Mavi', taxNumber: '1234567890' });
    expect(find(clients, quote)).toEqual(['b', {}]);
  });

  it('is not one the author has ruled out, which is not suggested either', () => {
    const party = { company: 'Mavi', taxNumber: '1234567890', email: 'a@example.com' };
    const ruledOut = client('a', party, { excludedNumbers: [NUMBER] });
    expect(find([ruledOut], quoteFor(party))).toEqual([null, {}]);
  });

  it('is nobody for a quote without a client, or with nothing but signs', () => {
    const clients = [client('a', { name: 'Ali' }), client('b', { company: '–' })];
    expect(find(clients, quoteFor({}))).toEqual([null, {}]);
    expect(find(clients, quoteFor({ company: '—', name: '?', taxNumber: '-' }))).toEqual([
      null,
      {},
    ]);
  });
});

describe('the history of all clients', () => {
  it('takes whole quotes, by what their latest revision says', () => {
    const first = quoteFor({ company: 'Mavy' }, { id: '1', status: 'approved' });
    const second = quoteFor({ company: 'Mavi' }, { id: '2', revision: 2 });
    const histories = clientHistories(
      [client('a', { company: 'Mavi' }), client('b', { company: 'Mavy' })],
      [first, second],
    );
    expect(histories.get('a')?.families).toEqual([
      { number: NUMBER, current: second, previous: [first] },
    ]);
    expect(histories.get('b')).toEqual({ families: [], suggestions: [] });
  });

  it('never counts a quote twice, nor suggests one that counts', () => {
    const text = fc.constantFrom('', 'Mavi', 'MAVİ', 'Yeşil');
    const party = fc.record({
      company: text,
      name: text,
      email: fc.constantFrom('', 'a@example.com', 'b@example.com'),
      taxNumber: fc.constantFrom('', '1234567890', '9876543210', '11111111111'),
    });
    const numbers = ['A-1', 'A-2', 'A-3'];
    const saved = fc.record({ party, excluded: fc.subarray(numbers) });
    return fc.assert(
      fc.property(
        fc.array(saved, { maxLength: 5 }),
        fc.tuple(party, party, party),
        fc.array(fc.tuple(fc.nat(4), fc.constantFrom(...numbers)), { maxLength: 4 }),
        (entries, parties, links) => {
          let clients = entries.map((entry, index) =>
            client(`c${index}`, entry.party, { excludedNumbers: entry.excluded }),
          );
          for (const [index, number] of links) clients = linkNumber(clients, `c${index}`, number);
          const quotes = parties.map((entry, index) =>
            quoteFor(entry, { id: `q${index}`, number: `A-${index + 1}` }),
          );
          const histories = [...clientHistories(clients, quotes).values()];
          const counted = histories.flatMap(({ families }) => families.map(({ number }) => number));
          const suggested = histories.flatMap(({ suggestions }) =>
            suggestions.map(({ family }) => family.number),
          );
          expect(new Set(counted).size).toBe(counted.length);
          expect(suggested.filter((number) => counted.includes(number))).toEqual([]);
        },
      ),
    );
  });
});

describe('taking back a decision', () => {
  it('brings back who had the quote and who had not', () => {
    const before = [
      client('a', {}, { linkedNumbers: [NUMBER] }),
      client('b', {}, { excludedNumbers: ['X', NUMBER] }),
      client('c', {}),
    ];
    const links = linksOfNumber(before, NUMBER);
    expect(links).toEqual({ linkedTo: 'a', excludedFrom: ['b'] });
    const after = linkNumber(before, 'b', NUMBER);
    expect(withLinksOfNumber(after, NUMBER, links)).toEqual(before);
    const none = { linkedTo: null, excludedFrom: [] };
    expect(linksOfNumber(withLinksOfNumber(after, NUMBER, none), NUMBER)).toEqual(none);
  });
});
