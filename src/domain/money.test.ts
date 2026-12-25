import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allocate, mulDivRound, sum, zip } from './money';

describe('mulDivRound', () => {
  it('rounds halves up', () => {
    expect(mulDivRound(5, 1, 10)).toBe(1);
    expect(mulDivRound(4, 1, 10)).toBe(0);
    expect(mulDivRound(15, 1, 10)).toBe(2);
  });

  it('avoids the floating point error of 1.005 * 100', () => {
    // 1.005 units at 1.00: floating point gives 100.49999999999999.
    expect(mulDivRound(100, 1_005, 1_000)).toBe(101);
  });

  it('stays exact when the intermediate product exceeds 2^53', () => {
    expect(mulDivRound(9_007_199_254_740_991, 9_999, 9_999)).toBe(9_007_199_254_740_991);
  });

  it('refuses results it cannot represent', () => {
    expect(() => mulDivRound(Number.MAX_SAFE_INTEGER, 2, 1)).toThrow(RangeError);
  });
});

describe('zip', () => {
  it('pairs values and refuses arrays of different length', () => {
    expect(zip([1, 2], ['a', 'b'])).toEqual([
      [1, 'a'],
      [2, 'b'],
    ]);
    expect(() => zip([1], [])).toThrow(RangeError);
  });
});

describe('allocate', () => {
  it('gives the leftover unit to the largest remainder', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(10, [1, 5, 3])).toEqual([1, 6, 3]);
  });

  it('handles nothing to allocate', () => {
    expect(allocate(0, [0, 0])).toEqual([0, 0]);
    expect(allocate(0, [])).toEqual([]);
  });

  it('refuses to allocate an amount over zero weights', () => {
    expect(() => allocate(1, [0, 0])).toThrow(RangeError);
  });

  it('always adds up, and each part is within one unit of its exact share', async () => {
    const weights = fc
      .array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 1, maxLength: 30 })
      .filter((values) => sum(values) > 0);
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000 }), weights, (total, values) => {
        const parts = allocate(total, values);
        expect(sum(parts)).toBe(total);
        parts.forEach((part, index) => {
          const exact = (total * (values[index] ?? 0)) / sum(values);
          expect(Math.abs(part - exact)).toBeLessThan(1.000001);
        });
      }),
    );
  });
});
