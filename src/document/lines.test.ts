import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { splitLines } from './lines';

const LINE_HEIGHT = 18;

/** Stands in for the browser: wraps after every `width` visible characters. */
function wrapEvery(width: number, text: string) {
  const starts = Array.from(new Intl.Segmenter().segment(text), ({ index }) => index);
  return (start: number, end: number) => {
    const index = starts.indexOf(start);
    if (index === -1 || end !== (starts[index + 1] ?? text.length)) {
      throw new Error(`[${start}, ${end}) is not a whole character`);
    }
    return Math.floor(index / width) * LINE_HEIGHT;
  };
}
const split = (width: number, text: string) => splitLines(text, wrapEvery(width, text));

describe('splitLines', () => {
  it('cuts where the vertical position changes', () => {
    expect(split(4, 'abcdefghij')).toEqual(['abcd', 'efgh', 'ij']);
    expect(split(20, 'abc')).toEqual(['abc']);
    expect(split(4, '')).toEqual([]);
  });

  it('drops the spaces a line was wrapped at', () => {
    expect(split(4, 'abc def')).toEqual(['abc', 'def']);
  });

  it('keeps emoji and combined characters whole, wherever the line ends', () => {
    const family = '👩‍👩‍👧';
    const flag = '🇹🇷';
    expect(split(1, `😀${family}${flag}e\u0301`)).toEqual(['😀', family, flag, 'e\u0301']);
    expect(split(2, `a😀b😀c`)).toEqual(['a😀', 'b😀', 'c']);
  });

  it('loses nothing, whatever the text', async () => {
    const text = fc.string({ unit: 'grapheme', maxLength: 200 }).map((s) => s.replace(/\s/g, '-'));
    await fc.assert(
      fc.property(text, fc.integer({ min: 1, max: 30 }), (value, width) => {
        expect(split(width, value).join('')).toBe(value);
      }),
    );
  });
});
