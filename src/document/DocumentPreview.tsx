import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DocumentPages } from './DocumentPages';
import type { DocumentLayout } from './layout';
import { PAGE_HEIGHT_PX, PAGE_WIDTH_PX } from './page';

/** The printed pages, scaled to the available width. */
export function DocumentPreview({ layout }: { layout: DocumentLayout }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const fit = () => {
      const width = element.clientWidth;
      if (width > 0) setScale(Math.min(1.25, width / PAGE_WIDTH_PX));
    };
    fit(); // Right away, so that the first frame already shows the pages.
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  const wrap = useCallback(
    (page: ReactNode, index: number) => (
      <div
        key={index}
        className="mx-auto overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-stone-200"
        style={{ width: PAGE_WIDTH_PX * scale, height: PAGE_HEIGHT_PX * scale }}
      >
        <div className="origin-top-left" style={{ transform: `scale(${scale})` }}>
          {page}
        </div>
      </div>
    ),
    [scale],
  );

  return (
    <div ref={ref} className="grid gap-5">
      {scale > 0 && <DocumentPages layout={layout} wrap={wrap} />}
    </div>
  );
}
