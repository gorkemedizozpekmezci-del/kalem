import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { DocumentContent } from './blocks';
import { BlockContent, DocumentPages, documentStyle } from './DocumentPages';
import './document.css';
import { layOut, type DocumentInfo, type DocumentLayout } from './layout';
import { pdfTitle } from './pdf-title';

interface DocumentLayerProps {
  /** Both have to stay the same objects as long as nothing changes. */
  info: DocumentInfo;
  content: DocumentContent;
  /** The last reported layout; `null` until the first one. */
  layout: DocumentLayout | null;
  onLayout: (layout: DocumentLayout) => void;
}

/**
 * Lives outside the app's own element and is invisible on screen. It measures the document,
 * reports how it divides into pages, and holds those same pages for printing. While it is mounted,
 * the browser's own print command prints the document, too.
 */
export function DocumentLayer({ info, content, layout, onLayout }: DocumentLayerProps) {
  const measureRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (measureRef.current) onLayout(layOut(measureRef.current, info, content));
  }, [info, content, onLayout]);

  // Browsers suggest the page title as the name of the PDF file, and declare it to be in the language
  // of the page, which is that of the app.
  const title = pdfTitle(info);
  useEffect(() => {
    const page = document.documentElement;
    let previous: { title: string; lang: string } | null = null;
    const describe = () => {
      previous ??= { title: document.title, lang: page.lang };
      document.title = title;
      page.lang = info.language;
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
  }, [title, info.language]);

  return createPortal(
    <>
      <div
        ref={measureRef}
        aria-hidden
        lang={info.language}
        className="doc-measure doc-root"
        data-design={info.brand.design}
        style={documentStyle(info)}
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
