const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Splits text where the browser wrapped it. `topAt` returns the vertical position of the characters
 * in `[start, end)`. Only whole user-visible characters are measured and cut, so that an emoji made
 * of several code units is never torn apart.
 */
export function splitLines(text: string, topAt: (start: number, end: number) => number): string[] {
  const starts = Array.from(graphemes.segment(text), ({ index }) => index);
  const offset = (index: number) => starts[index] ?? text.length;
  const topOf = (index: number) => topAt(offset(index), offset(index + 1));

  const lines: string[] = [];
  let start = 0;
  while (start < starts.length) {
    const top = topOf(start);
    // Binary search for the first character on a later line.
    let low = start + 1;
    let high = starts.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (topOf(middle) > top + 1) high = middle;
      else low = middle + 1;
    }
    lines.push(text.slice(offset(start), offset(low)).trimEnd());
    start = low;
  }
  return lines;
}
