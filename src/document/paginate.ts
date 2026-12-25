/**
 * Distributes measured blocks over pages. Pure, so the rules can be tested without a browser.
 *
 * - Blocks are never cut, except paragraphs, which may continue on the next page at a line break.
 * - A block with `keepWithNext` (a heading) never ends a page.
 * - Blocks of a table name its `header`, which is repeated on every page the table reaches.
 */
export interface MeasuredBlock {
  key: string;
  height: number;
  keepWithNext?: boolean;
  header?: string;
  /** Empty space between blocks; dropped at the top of a page. */
  isSpacer?: boolean;
  /** Present for paragraphs. */
  lines?: { count: number; height: number };
}

export type Fragment =
  | { kind: 'header'; id: string }
  /** `lines` is set when only part of a paragraph is on this page: `[from, to)`. */
  | { kind: 'block'; key: string; lines?: [from: number, to: number] };

/** Fewer lines than this are not left alone at the bottom or the top of a page. */
const MIN_LINES = 2;

export function paginate(
  blocks: readonly MeasuredBlock[],
  headerHeights: Readonly<Record<string, number>>,
  pageHeight: number,
): Fragment[][] {
  let page: Fragment[] = [];
  const pages = [page];
  let used = 0;
  let activeHeader: string | undefined;

  const startPage = () => {
    page = [];
    pages.push(page);
    used = 0;
    activeHeader = undefined;
  };
  const enterHeader = (header: string | undefined) => {
    if (header !== undefined && header !== activeHeader) {
      page.push({ kind: 'header', id: header });
      used += headerHeights[header] ?? 0;
    }
    activeHeader = header;
  };

  /** Height that has to fit on the page for the block at `start` to begin there. */
  const requiredHeight = (start: number): number => {
    let height = 0;
    let header = activeHeader;
    for (const block of blocks.slice(start)) {
      if (block.header !== undefined && block.header !== header) {
        height += headerHeights[block.header] ?? 0;
      }
      header = block.header;
      if (!block.keepWithNext) {
        const { lines } = block;
        return (
          height + (lines && lines.count >= 2 * MIN_LINES ? MIN_LINES * lines.height : block.height)
        );
      }
      height += block.height;
    }
    return height;
  };

  const placeParagraph = (block: MeasuredBlock, lines: { count: number; height: number }) => {
    let from = 0;
    for (;;) {
      const remaining = lines.count - from;
      const fitting = Math.floor((pageHeight - used) / lines.height);
      if (remaining <= fitting) {
        page.push({ kind: 'block', key: block.key, lines: [from, lines.count] });
        used += remaining * lines.height;
        return;
      }
      const taken = Math.max(1, Math.min(fitting, remaining - MIN_LINES));
      page.push({ kind: 'block', key: block.key, lines: [from, from + taken] });
      from += taken;
      startPage();
      enterHeader(block.header);
    }
  };

  blocks.forEach((block, index) => {
    if (block.isSpacer) {
      if (page.length > 0) used += block.height;
      if (page.length > 0 && used <= pageHeight) page.push({ kind: 'block', key: block.key });
      return;
    }
    if (page.length > 0 && used + requiredHeight(index) > pageHeight) startPage();
    enterHeader(block.header);
    if (block.lines && used + block.height > pageHeight) {
      placeParagraph(block, block.lines);
    } else {
      page.push({ kind: 'block', key: block.key });
      used += block.height;
    }
  });
  return pages;
}
