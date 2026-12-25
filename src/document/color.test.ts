import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrastWithWhite, readableAccent } from './color';

const toRgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

describe('readableAccent', () => {
  it('keeps colors that are readable on white', () => {
    expect(readableAccent('#1f3a5f')).toBe('#1f3a5f');
    expect(readableAccent('#000000')).toBe('#000000');
  });

  it('makes any color readable, even yellow, pastel or white', async () => {
    const color = fc
      .integer({ min: 0, max: 0xffffff })
      .map((value) => `#${value.toString(16).padStart(6, '0')}`);
    await fc.assert(
      fc.property(fc.oneof(color, fc.constantFrom('#ffff00', '#ffd9e8', '#ffffff')), (hex) => {
        const result = readableAccent(hex);
        expect(result).toMatch(/^#[0-9a-f]{6}$/);
        expect(contrastWithWhite(toRgb(result))).toBeGreaterThanOrEqual(4.5);
      }),
    );
  });

  it('computes the reference contrast values', () => {
    expect(contrastWithWhite([0, 0, 0])).toBeCloseTo(21);
    expect(contrastWithWhite([255, 255, 255])).toBeCloseTo(1);
    expect(contrastWithWhite([119, 119, 119])).toBeCloseTo(4.48, 2); // #777
  });
});
