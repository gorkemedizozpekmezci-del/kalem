import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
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
import { MarginPanel, TotalsPanel } from './SidePanels';

type View = 'edit' | 'preview' | 'summary';

interface EditorWorkspaceProps {
  quote: Quote;
  /** Where to start on screens that only have room for one view. */
  initialView: 'edit' | 'preview';
  children: ReactNode;
}

/** The form next to the A4 preview or, on small screens, one of them at a time. */
export function EditorWorkspace({ quote, initialView, children }: EditorWorkspaceProps) {
  const { t } = useI18n();
  const isWide = useMediaQuery('(min-width: 80rem)');
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const [chosenView, setChosenView] = useState<View>(initialView);
  const [layout, setLayout] = useState<DocumentLayout | null>(null);
  // Typing stays fluent: the document catches up when there is time.
  const documentQuote = useDeferredValue(quote);
  const clientQuote = useMemo(() => toClientQuote(documentQuote), [documentQuote]);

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
      className="flex w-fit gap-1 rounded-lg bg-slate-200 p-1"
    >
      {views.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === view}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm"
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
    <>
      <DocumentLayer quote={clientQuote} layout={layout} onLayout={setLayout} />
      {!isWide && <div className="mb-5">{tabs}</div>}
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
            className="grid min-w-0 gap-4 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:pb-2"
          >
            {isWide && tabs}
            {view === 'preview' ? (
              layout && (
                <section className="px-px">
                  <DocumentPreview layout={layout} />
                </section>
              )
            ) : (
              <Summary quote={quote} isMarginHidden={isMarginHidden} />
            )}
          </div>
        )}
      </div>
    </>
  );
}

function Summary({ quote, isMarginHidden }: { quote: Quote; isMarginHidden: boolean }) {
  const pricing = computePricing(quote);
  return (
    <aside className="grid max-w-md gap-5">
      <TotalsPanel quote={quote} pricing={pricing} />
      {!isMarginHidden && <MarginPanel quote={quote} margin={computeMargin(quote, pricing)} />}
    </aside>
  );
}
