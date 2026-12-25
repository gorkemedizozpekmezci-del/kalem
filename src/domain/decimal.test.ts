import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseDecimal, toDecimalText } from './decimal';

describe('parseDecimal', () => {
  it.each([
    // [text, digits, expected]
    ['1500', 2, 150_000],
    ['1500,5', 2, 150_050],
    ['1500.5', 2, 150_050],
    ['1.500,50', 2, 150_050],
    ['1,500.50', 2, 150_050],
    ['1.234.567,89', 2, 123_456_789],
    ['1 500,50', 2, 150_050],
    ['1.500', 2, 150_000], // thousands: a price has no third decimal
    ['1,500', 2, 150_000],
    ['1.500', 3, 1_500], // decimal: a quantity does
    ['1.500.000', 3, 1_500_000_000],
    ['0,125', 3, 125],
    [',5', 2, 50],
    ['12,', 2, 1_200],
    ['1,5000', 2, 150],
    ['007', 0, 7],
  ])('reads %s with %i decimals as %i', (text, digits, expected) => {
    expect(parseDecimal(text, digits)).toBe(expected);
  });

  it.each([
    ['', 2],
    ['.', 2],
    ['abc', 2],
    ['-5', 2],
    ['1e5', 2],
    ['1,234.5.6', 2],
    ['1,2.5', 2],
    ['0.125', 2], // would silently lose a decimal
    ['1,5', 0],
    ['99999999999999999', 2],
  ])('rejects %j with %i decimals', (text, digits) => {
    expect(parseDecimal(text, digits)).toBeNull();
  });

  it('reads back everything it writes, with either separator', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000_000 }),
        fc.constantFrom(0, 2, 3),
        fc.constantFrom<',' | '.'>(',', '.'),
        (value, digits, separator) => {
          const text = toDecimalText(value, digits, separator);
          // "1.234" in a two-decimal field cannot occur: zeros are trimmed to at most two places.
          expect(parseDecimal(text, digits)).toBe(value);
        },
      ),
    );
  });
});
