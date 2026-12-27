import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { buildDocument } from '../../document/blocks';
import { DocumentLayer } from '../../document/DocumentLayer';
import { DocumentPreview } from '../../document/DocumentPreview';
import type { DocumentLayout } from '../../document/layout';
import { toClientQuote } from '../../domain/client-quote';
import { computeMargin } from '../../domain/margin';
import { computePricing } from '../../domain/pricing';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { usePrivacy } from '../privacy';
import { OpenPartsContext, useOpenParts } from './parts';
import { SectionMap } from './SectionMap';
import type { Edit } from './session';
import { StyleBar } from './StyleBar';
import { MarginPanel, TotalsPanel } from './SidePanels';

type View = 'edit' | 'preview' | 'summary';

interface EditorWorkspaceProps {
  quote: Quote;
  /** `null` for a quote that can no longer be edited. */
  edit: Edit | null;
  topBar: ReactNode;
  /** Between the bars at the top and the quote. */
  banner?: ReactNode;
  /** Shown below the margin, and hidden with it. */
  desk?: ReactNode;
  /** Where to start on screens that only have room for one view. */
  initialView: 'edit' | 'preview';
  children: ReactNode;
}

/** The form next to the A4 preview or, on small screens, one of them at a time. */
export function EditorWorkspace({
  quote,
  edit,
  topBar,
  banner,
  desk,
  initialView,
  children,
}: EditorWorkspaceProps) {
  const { t } = useI18n();
  const openParts = useOpenParts();
  const isWide = useMediaQuery('(min-width: 80rem)');
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const [chosenView, setChosenView] = useState<View>(initialView);
  const [layout, setLayout] = useState<DocumentLayout | null>(null);
  // Typing stays fluent: the document catches up when there is time.
  const documentQuote = useDeferredValue(quote);
  const clientQuote = useMemo(() => toClientQuote(documentQuote), [documentQuote]);
  const content = useMemo(() => buildDocument(clientQuote), [clientQuote]);

  // The form is always visible on wide screens, so choosing it there means nothing.
  const view = isWide && chosenView === 'edit' ? 'preview' : chosenView;
  const views: [View, string][] = [
    ...(isWide ? [] : [['edit', t('editor.view.edit')] as [View, string]]),
    ['preview', t('editor.view.preview')],
    ['summary', t(isMarginHidden ? 'editor.view.summary' : 'editor.view.summaryMargin')],
  ];
  const tabs = (
    <div
      role="group"
      aria-label={t('editor.view')}
      className="flex w-fit gap-1 rounded-lg bg-stone-200 p-1"
    >
      {views.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === view}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-stone-700 aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm"
          onClick={() => {
            setChosenView(id);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <OpenPartsContext value={openParts}>
      <DocumentLayer info={clientQuote} content={content} layout={layout} onLayout={setLayout} />
      {/* On wide screens all of it stays at the top; on small ones, only the map does. */}
      <div className="max-xl:contents xl:sticky xl:top-0 xl:z-10">
        {topBar}
        {!isWide && <div className="my-3">{tabs}</div>}
        {(isWide || view === 'edit') && (
          <SectionMap quote={documentQuote} isDraft={edit !== null} />
        )}
      </div>
      <div className="h-5" />
      {banner}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        {/* Hidden rather than removed, so that nothing half-typed is lost. */}
        <div hidden={!isWide && view !== 'edit'} className="min-w-0">
          {children}
        </div>
        {view !== 'edit' && (
          <div
            role="region"
            aria-label={t(view === 'preview' ? 'editor.view.preview' : 'editor.view.summary')}
            // On wide screens this scrolls on its own, so the keyboard has to reach it.
            tabIndex={isWide ? 0 : undefined}
            className="grid min-w-0 gap-4 xl:sticky xl:top-28 xl:max-h-[calc(100dvh-8rem)] xl:overflow-y-auto xl:pb-2"
          >
            <div className="flex flex-wrap items-center gap-3 bg-paper xl:sticky xl:top-0 xl:z-[1] xl:pb-1">
              {isWide && tabs}
              {view === 'preview' && (
                <StyleBar
                  brand={quote.brand}
                  pageCount={layout?.pages.length ?? null}
                  onChange={
                    edit &&
                    ((patch, isPicking) => {
                      edit(
                        (q) => ({ ...q, brand: { ...q.brand, ...patch } }),
                        isPicking ? 'accentColor' : undefined,
                      );
                    })
                  }
                />
              )}
            </div>
            {view === 'preview' ? (
              layout && (
                <section className="px-px">
                  <DocumentPreview layout={layout} />
                </section>
              )
            ) : (
              <Summary quote={quote} isMarginHidden={isMarginHidden} desk={desk} />
            )}
          </div>
        )}
      </div>
    </OpenPartsContext>
  );
}

interface SummaryProps {
  quote: Quote;
  isMarginHidden: boolean;
  desk: ReactNode;
}

function Summary({ quote, isMarginHidden, desk }: SummaryProps) {
  const pricing = computePricing(quote);
  return (
    <aside className="grid max-w-md gap-5">
      <TotalsPanel quote={quote} pricing={pricing} />
      {!isMarginHidden && (
        <MarginPanel quote={quote} margin={computeMargin(quote, pricing)}>
          {desk}
        </MarginPanel>
      )}
    </aside>
  );
}
