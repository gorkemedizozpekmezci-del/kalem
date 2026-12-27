import type { ClientQuote } from '../domain/client-quote';
import type { DocumentContent } from './blocks';
import { splitLines } from './lines';
import { BODY_HEIGHT_PX } from './page';
import { paginate, type Fragment, type MeasuredBlock } from './paginate';

/** What the pages say about themselves, whatever is on them. */
export type DocumentInfo = Pick<ClientQuote, 'number' | 'revision' | 'language' | 'brand'> & {
  /** Drafts are marked as such on every page. */
  isDraft: boolean;
  /** Names the PDF file, next to the number. */
  title: string;
  /** At the bottom of every page. */
  footnote?: string;
};

/** A document that has been divided into pages. */
export interface DocumentLayout {
  info: DocumentInfo;
  content: DocumentContent;
  pages: Fragment[][];
  /** The lines each text block was broken into on screen, reused as they are on paper. */
  lines: ReadonlyMap<string, readonly string[]>;
}

function visualLines(node: Text): string[] {
  const range = document.createRange();
  return splitLines(node.data, (start, end) => {
    range.setStart(node, start);
    range.setEnd(node, end);
    return range.getBoundingClientRect().top;
  });
}

/** `root` holds every block and table header of `content`, marked with data attributes. */
export function layOut(
  root: HTMLElement,
  info: DocumentInfo,
  content: DocumentContent,
): DocumentLayout {
  const heights = new Map<string, number>();
  const headerHeights: Record<string, number> = {};
  const lines = new Map<string, string[]>();
  for (const element of root.querySelectorAll<HTMLElement>('[data-block], [data-header]')) {
    const { height } = element.getBoundingClientRect();
    const { block, header } = element.dataset;
    if (block !== undefined) heights.set(block, height);
    if (header !== undefined) headerHeights[header] = height;
    if (block !== undefined && element.dataset['text'] !== undefined) {
      lines.set(
        block,
        [...element.children].flatMap((paragraph) =>
          paragraph.firstChild instanceof Text ? visualLines(paragraph.firstChild) : [''],
        ),
      );
    }
  }

  const measured = content.blocks.map((block): MeasuredBlock => {
    const height = heights.get(block.key) ?? 0;
    const count = lines.get(block.key)?.length;
    return {
      key: block.key,
      height,
      isSpacer: block.kind === 'spacer',
      ...(block.keepWithNext !== undefined && { keepWithNext: block.keepWithNext }),
      ...(block.header !== undefined && { header: block.header }),
      ...(count !== undefined && { lines: { count, height: height / count } }),
    };
  });
  return { info, content, lines, pages: paginate(measured, headerHeights, BODY_HEIGHT_PX) };
}
