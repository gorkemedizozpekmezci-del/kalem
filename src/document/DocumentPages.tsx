import { Fragment, memo, type CSSProperties, type ReactNode } from 'react';
import { formatQuoteNumber } from '../domain/numbering';
import { createI18n } from '../i18n';
import { WideCell, type DocumentBlock, type TableHeader } from './blocks';
import { readableAccent } from './color';
import type { DocumentInfo, DocumentLayout } from './layout';

export function documentStyle({ brand }: Pick<DocumentInfo, 'brand'>): CSSProperties {
  return {
    '--doc-brand': brand.accentColor,
    '--doc-accent': readableAccent(brand.accentColor),
  } as CSSProperties;
}

export function BlockContent({
  block,
  lines,
}: {
  block: DocumentBlock;
  lines?: readonly string[];
}): ReactNode {
  switch (block.kind) {
    case 'node':
      return block.node;
    case 'spacer':
      return <div className="doc-spacer" />;
    case 'text':
      return (lines ?? block.text.split('\n')).map((line, index) => (
        <div key={index} className="doc-line">
          {line}
        </div>
      ));
  }
}

/** The timeline is no table: every milestone names its dates, and the rest is a drawing. */
const isTable = (header: string | undefined): header is string =>
  header !== undefined && header !== 'timeline';

interface DocumentPart {
  header?: string | undefined;
  isSpacer?: boolean;
  node: ReactNode;
}

/**
 * Names the tables, so that a PDF with tags says which column a number belongs to. The parts of a
 * table on one page follow each other, and the table begins again with its header on the next page.
 */
function groupTables(parts: DocumentPart[]): ReactNode[] {
  const groups: { header: string | undefined; nodes: ReactNode[] }[] = [];
  for (const { header, isSpacer, node } of parts) {
    const group = groups.at(-1);
    if (group && (isSpacer || group.header === header)) group.nodes.push(node);
    else groups.push({ header, nodes: [node] });
  }
  return groups.map(({ header, nodes }, index) =>
    isTable(header) ? (
      <div key={index} role="table">
        {nodes}
      </div>
    ) : (
      <Fragment key={index}>{nodes}</Fragment>
    ),
  );
}

/** One element per page, each exactly as large as a sheet of A4. */
export const DocumentPages = memo(function DocumentPages({
  layout,
  wrap = (page) => page,
}: {
  layout: DocumentLayout;
  wrap?: (page: ReactNode, index: number) => ReactNode;
}) {
  const { info, content, pages, lines } = layout;
  const { t } = createI18n(info.language);
  const blocks = new Map(content.blocks.map((block) => [block.key, block]));

  return pages.map((fragments, index) =>
    wrap(
      <div
        key={index}
        lang={info.language}
        className="doc-page"
        data-design={info.brand.design}
        style={documentStyle(info)}
      >
        {info.isDraft && (
          <p className="doc-draft doc-root" style={{ width: 'auto' }}>
            {t('doc.draft')}
          </p>
        )}
        <div className="doc-page-body doc-root">
          {groupTables(
            fragments.map((fragment, position) => {
              if (fragment.kind === 'header') {
                const node = content.headers[fragment.id as TableHeader];
                return { header: fragment.id, node: <div key={position}>{node}</div> };
              }
              const block = blocks.get(fragment.key);
              if (!block) return { node: null };
              const shown = lines.get(block.key)?.slice(...(fragment.lines ?? []));
              const part = <BlockContent block={block} {...(shown && { lines: shown })} />;
              const node = (
                <div
                  key={position}
                  className={block.kind === 'text' ? block.className : undefined}
                  style={shown && { whiteSpace: 'pre' }}
                >
                  {block.kind === 'text' && isTable(block.header) ? (
                    <WideCell>{part}</WideCell>
                  ) : (
                    part
                  )}
                </div>
              );
              return { header: block.header, isSpacer: block.kind === 'spacer', node };
            }),
          )}
        </div>
        <div className="doc-page-footer doc-root" style={{ width: 'auto' }}>
          <p>{formatQuoteNumber(info)}</p>
          {info.footnote !== undefined && <p>{info.footnote}</p>}
          <p>{t('doc.page', { page: index + 1, pages: pages.length })}</p>
        </div>
      </div>,
      index,
    ),
  );
});
