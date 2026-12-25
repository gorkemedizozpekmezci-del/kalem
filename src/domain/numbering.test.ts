import { describe, expect, it } from 'vitest';
import {
  formatQuoteNumber,
  mergeCounters,
  nextQuoteNumber,
  numberPrefixSchema,
  type Counters,
} from './numbering';

const next = (numbersInUse: string[], counters: Counters = {}, year = 2026) =>
  nextQuoteNumber({ prefix: 'TKL', year, counters, numbersInUse });

describe('nextQuoteNumber', () => {
  it('starts at 001 and records the sequence', () => {
    expect(next([])).toEqual({ number: 'TKL-2026-001', counters: { 'TKL-2026': 1 } });
  });

  it('continues after whichever is ahead: the counter or the numbers in use', () => {
    expect(next(['TKL-2026-007'], { 'TKL-2026': 3 }).number).toBe('TKL-2026-008');
    expect(next(['TKL-2026-002'], { 'TKL-2026': 9 }).number).toBe('TKL-2026-010');
  });

  it('restarts every year and keeps prefixes apart', () => {
    const result = next(['TKL-2026-007', 'ABC-2027-004'], { 'TKL-2026': 7 }, 2027);
    expect(result.number).toBe('TKL-2027-001');
    expect(result.counters).toEqual({ 'TKL-2026': 7, 'TKL-2027': 1 });
  });

  it('ignores numbers that only look similar', () => {
    const lookalikes = [
      'TKL-2026-',
      'TKL-2026-12a',
      'TKL-2026-99999999999999999999',
      'XTKL-2026-5',
    ];
    expect(next(lookalikes).number).toBe('TKL-2026-001');
  });

  it('grows past three digits', () => {
    expect(next(['TKL-2026-999']).number).toBe('TKL-2026-1000');
  });
});

describe('formatQuoteNumber', () => {
  it('shows the revision only from the second one on', () => {
    expect(formatQuoteNumber({ number: 'TKL-2026-001', revision: 1 })).toBe('TKL-2026-001');
    expect(formatQuoteNumber({ number: 'TKL-2026-001', revision: 2 })).toBe('TKL-2026-001-R2');
  });
});

describe('mergeCounters', () => {
  it('keeps the higher value of each series', () => {
    expect(mergeCounters({ a: 1, b: 5 }, { a: 3, c: 2 })).toEqual({ a: 3, b: 5, c: 2 });
  });
});

describe('numberPrefixSchema', () => {
  it('allows letters and digits, including Turkish ones', () => {
    expect(numberPrefixSchema.safeParse('İŞ24').success).toBe(true);
    for (const invalid of ['', 'A-B', 'A B', 'ABCDEFGHIJK']) {
      expect(numberPrefixSchema.safeParse(invalid).success).toBe(false);
    }
  });
});
