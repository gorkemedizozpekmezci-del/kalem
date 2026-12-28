import { describe, expect, it } from 'vitest';
import { fitWithin, shrink } from './image';

describe('fitWithin', () => {
  it.each([
    [
      { width: 4_000, height: 1_000 },
      { width: 800, height: 200 },
    ],
    [
      { width: 1_000, height: 4_000 },
      { width: 100, height: 400 },
    ],
    [
      { width: 300, height: 100 },
      { width: 300, height: 100 },
    ], // never enlarged
    [
      { width: 100_000, height: 1 },
      { width: 800, height: 1 },
    ], // never vanishes
  ])('fits %j into 800 x 400 as %j', (size, expected) => {
    expect(fitWithin(size, { width: 800, height: 400 })).toEqual(expected);
  });
});

describe('shrink', () => {
  it('always gets smaller, and gives up instead of repeating a size forever', () => {
    let size = { width: 800, height: 3 };
    let steps = 0;
    expect(() => {
      for (; steps < 100; steps++) {
        const next = shrink(size);
        expect(next.width * next.height).toBeLessThan(size.width * size.height);
        size = next;
      }
    }).toThrow('small enough');
    expect(size).toEqual({ width: 1, height: 1 });
  });
});
