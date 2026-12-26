import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ClientQuote } from '../domain/client-quote';
import { buildDocument } from './blocks';
import { BlockContent, DocumentPages, documentStyle } from './DocumentPages';
import './document.css';
import { layOut, type DocumentLayout } from './layout';
import { pdfTitle } from './pdf-title';

interface DocumentLayerProps {
  quote: ClientQuote;
  /** The last reported layout; `null` until the first one. */
  layout: DocumentLayout | null;
  onLayout: (layout: DocumentLayout) => void;
}

/**
 * Lives outside the app's own element and is invisible on screen. It measures the document,
 * reports how it divides into pages, and holds those same pages for printing. While it is mounted,
 * the browser's own print command prints the document, too.
 */
export function DocumentLayer({ quote, layout, onLayout }: DocumentLayerProps) {
  const content = useMemo(() => buildDocument(quote), [quote]);
  const measureRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (measureRef.current) onLayout(layOut(measureRef.current, quote, content));
  }, [quote, content, onLayout]);

  // Browsers suggest the page title as the name of the PDF file, and declare it to be in the language
  // of the page, which is that of the app.
  const title = pdfTitle(quote);
  useEffect(() => {
    const page = document.documentElement;
    let previous: { title: string; lang: string } | null = null;
    const describe = () => {
      previous ??= { title: document.title, lang: page.lang };
      document.title = title;
      page.lang = quote.language;
    };
    const restore = () => {
      if (previous) {
        document.title = previous.title;
        page.lang = previous.lang;
      }
      previous = null;
    };
    window.addEventListener('beforeprint', describe);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', describe);
      window.removeEventListener('afterprint', restore);
      restore();
    };
  }, [title, quote.language]);

  return createPortal(
    <>
      <div
        ref={measureRef}
        aria-hidden
        lang={quote.language}
        className="doc-measure doc-root"
        data-design={quote.brand.design}
        style={documentStyle(quote)}
      >
        {content.blocks.map((block) => (
          <div
            key={block.key}
            data-block={block.key}
            {...(block.kind === 'text' && { 'data-text': '', className: block.className })}
          >
            <BlockContent block={block} />
          </div>
        ))}
        {Object.entries(content.headers).map(([id, header]) => (
          <div key={id} data-header={id}>
            {header}
          </div>
        ))}
      </div>
      <div className="doc-print">
        {/* Without a margin there is no room for the browser's own header and footer. */}
        <style>{'@page { size: A4; margin: 0; }'}</style>
        {layout && <DocumentPages layout={layout} />}
      </div>
    </>,
    document.body,
  );
}
