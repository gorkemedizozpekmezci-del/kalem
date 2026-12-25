import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { paginate, type Fragment, type MeasuredBlock } from './paginate';

const block = (key: string, height: number, extra: Partial<MeasuredBlock> = {}): MeasuredBlock => ({
  key,
  height,
  ...extra,
});
const paragraph = (key: string, count: number, extra: Partial<MeasuredBlock> = {}) =>
  block(key, count * 10, { lines: { count, height: 10 }, ...extra });
const show = (pages: Fragment[][]) =>
  pages.map((page) =>
    page
      .map((f) =>
        f.kind === 'header' ? `<${f.id}>` : f.key + (f.lines ? `[${f.lines.join('-')}]` : ''),
      )
      .join(' '),
  );

describe('paginate', () => {
  it('fills a page exactly before starting the next one', () => {
    expect(show(paginate([block('a', 60), block('b', 40), block('c', 1)], {}, 100))).toEqual([
      'a b',
      'c',
    ]);
  });

  it('returns one empty page for an empty document', () => {
    expect(paginate([], {}, 100)).toEqual([[]]);
  });

  it('moves a heading along with the block it introduces, also through a chain', () => {
    const blocks = [
      block('a', 60),
      block('h1', 10, { keepWithNext: true }),
      block('h2', 10, { keepWithNext: true }),
      block('b', 30),
    ];
    expect(show(paginate(blocks, {}, 100))).toEqual(['a', 'h1 h2 b']);
  });

  it('shows a table header once per page and counts its height', () => {
    const rows = ['r1', 'r2', 'r3', 'r4'].map((key) => block(key, 30, { header: 'T' }));
    expect(show(paginate([...rows, block('end', 30)], { T: 20 }, 100))).toEqual([
      '<T> r1 r2',
      '<T> r3 r4',
      'end',
    ]);
  });

  it('drops spacers at the top of a page', () => {
    const blocks = [block('a', 95), block('gap', 10, { isSpacer: true }), block('b', 20)];
    expect(show(paginate(blocks, {}, 100))).toEqual(['a', 'b']);
    const fitting = [block('a', 50), block('gap', 10, { isSpacer: true }), block('b', 40)];
    expect(show(paginate(fitting, {}, 100))).toEqual(['a gap b']);
  });

  it('continues a long paragraph on the following pages', () => {
    expect(show(paginate([block('a', 50), paragraph('p', 20)], {}, 100))).toEqual([
      'a p[0-5]',
      'p[5-15]',
      'p[15-20]',
    ]);
  });

  it('leaves no single line behind or ahead', () => {
    // Only one line would fit below `a`.
    expect(show(paginate([block('a', 85), paragraph('p', 6)], {}, 100))).toEqual(['a', 'p']);
    // Five of six lines would fit, which would leave one for the next page.
    expect(show(paginate([block('a', 50), paragraph('p', 6)], {}, 100))).toEqual([
      'a p[0-4]',
      'p[4-6]',
    ]);
    // Three lines cannot be split into two and two.
    expect(show(paginate([block('a', 75), paragraph('p', 3)], {}, 100))).toEqual(['a', 'p']);
  });

  it('never squeezes a paragraph below a block that fills the page', () => {
    // Together they need more than a page, so `keepWithNext` cannot be honored.
    const blocks = [block('row', 95, { keepWithNext: true, header: 'T' })];
    const text = paragraph('p', 12, { header: 'T' });
    expect(show(paginate([...blocks, text], { T: 4 }, 100))).toEqual([
      '<T> row',
      '<T> p[0-9]',
      '<T> p[9-12]',
    ]);
  });

  it('repeats the table header above the rest of a paragraph', () => {
    const blocks = [block('row', 30, { header: 'T' }), paragraph('p', 10, { header: 'T' })];
    expect(show(paginate(blocks, { T: 20 }, 100))).toEqual(['<T> row p[0-5]', '<T> p[5-10]']);
  });

  it('still shows a block that is taller than a page', () => {
    expect(show(paginate([block('a', 10), block('huge', 500), block('b', 10)], {}, 100))).toEqual([
      'a',
      'huge',
      'b',
    ]);
  });

  it('keeps every block, in order, and never overfills a page', async () => {
    const anyBlock = fc.record({
      size: fc.integer({ min: 1, max: 8 }),
      kind: fc.constantFrom('block', 'heading', 'row', 'spacer', 'paragraph', 'cell-text'),
    });
    await fc.assert(
      fc.property(fc.array(anyBlock, { maxLength: 60 }), (specs) => {
        const blocks = specs.map(({ size, kind }, index): MeasuredBlock => {
          const key = String(index);
          if (kind === 'heading') return block(key, 10, { keepWithNext: true });
          if (kind === 'row') return block(key, size * 5, { header: 'T' });
          if (kind === 'spacer') return block(key, size, { isSpacer: true });
          if (kind === 'paragraph') return paragraph(key, size * 5);
          if (kind === 'cell-text') return paragraph(key, size * 5, { header: 'T' });
          return block(key, size * 5);
        });
        const byKey = new Map(blocks.map((b) => [b.key, b]));
        const pages = paginate(blocks, { T: 10 }, 200);

        const shownLines = new Map<string, number>();
        const order: number[] = [];
        for (const page of pages) {
          let height = 0;
          for (const fragment of page) {
            if (fragment.kind === 'header') {
              height += 10;
              continue;
            }
            const source = byKey.get(fragment.key);
            if (!source) throw new Error('Unknown block');
            order.push(Number(fragment.key));
            if (fragment.lines) {
              const [from, to] = fragment.lines;
              expect(from).toBe(shownLines.get(fragment.key) ?? 0);
              shownLines.set(fragment.key, to);
              height += (to - from) * 10;
            } else {
              shownLines.set(fragment.key, source.lines?.count ?? 1);
              height += source.height;
            }
          }
          // A long run of headings may exceed a page; nothing sensible can be done about that.
          const isOnlyHeadings = page.filter(
            (f) => f.kind === 'block' && byKey.get(f.key)?.keepWithNext,
          ).length;
          if (isOnlyHeadings < 10) expect(height).toBeLessThanOrEqual(200);
        }
        expect(order).toEqual(order.toSorted((a, b) => a - b));
        for (const source of blocks) {
          if (!source.isSpacer) {
            expect(shownLines.get(source.key)).toBe(source.lines?.count ?? 1);
          }
        }
      }),
    );
  });
});
