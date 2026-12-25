import { memo, type CSSProperties, type ReactNode } from 'react';
import type { ClientQuote } from '../domain/client-quote';
import { formatQuoteNumber } from '../domain/numbering';
import { createI18n } from '../i18n';
import { type DocumentBlock, type TableHeader } from './blocks';
import { readableAccent } from './color';
import type { DocumentLayout } from './layout';

export function documentStyle({ brand }: ClientQuote): CSSProperties {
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

/** One element per page, each exactly as large as a sheet of A4. */
export const DocumentPages = memo(function DocumentPages({
  layout,
  wrap = (page) => page,
}: {
  layout: DocumentLayout;
  wrap?: (page: ReactNode, index: number) => ReactNode;
}) {
  const { quote, content, pages, lines } = layout;
  const { t } = createI18n(quote.language);
  const blocks = new Map(content.blocks.map((block) => [block.key, block]));

  return pages.map((fragments, index) =>
    wrap(
      <div
        key={index}
        lang={quote.language}
        className="doc-page"
        data-design={quote.brand.design}
        style={documentStyle(quote)}
      >
        {quote.isDraft && (
          <p className="doc-draft doc-root" style={{ width: 'auto' }}>
            {t('doc.draft')}
          </p>
        )}
        <div className="doc-page-body doc-root">
          {fragments.map((fragment, position) => {
            if (fragment.kind === 'header') {
              return <div key={position}>{content.headers[fragment.id as TableHeader]}</div>;
            }
            const block = blocks.get(fragment.key);
            if (!block) return null;
            const shown = lines.get(block.key)?.slice(...(fragment.lines ?? []));
            return (
              <div
                key={position}
                className={block.kind === 'text' ? block.className : undefined}
                style={shown && { whiteSpace: 'pre' }}
              >
                <BlockContent block={block} {...(shown && { lines: shown })} />
              </div>
            );
          })}
        </div>
        <div className="doc-page-footer doc-root" style={{ width: 'auto' }}>
          <p>{formatQuoteNumber(quote)}</p>
          <p>{t('doc.page', { page: index + 1, pages: pages.length })}</p>
        </div>
      </div>,
      index,
    ),
  );
});
