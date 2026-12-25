import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { toLocalIsoDate } from '../../domain/dates';
import {
  allowedStatuses,
  groupFamilies,
  isExpired,
  type QuoteFamily,
} from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { clearNotice, runAction, showNotice, useNotice } from '../../ui/notice';
import { LIST_HREF, navigate, quoteHref } from '../../ui/route';
import { usePageTitle } from '../../ui/usePageTitle';
import { SendDialog } from '../quotes/SendDialog';
import { StatusBadge } from '../quotes/StatusBadge';
import { useWorkspace, workspace } from '../workspace';
import { ClientFileDialog } from './ClientFileDialog';
import { EditorForm } from './EditorForm';
import { EditorWorkspace } from './EditorWorkspace';
import { MarginToggle } from '../privacy';
import { createEditSession, type Edit, type SaveState } from './session';

export function EditorPage({ id }: { id: string }) {
  const { t } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const quote = quotes.find((candidate) => candidate.id === id);
  const family = useMemo(
    () => groupFamilies(quotes).find(({ number }) => number === quote?.number),
    [quotes, quote?.number],
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  if (!quote || !family) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-slate-800">{t('editor.notFound')}</p>
        <Button
          variant="primary"
          className="mt-6"
          onClick={() => {
            navigate(LIST_HREF);
          }}
        >
          {t('detail.back')}
        </Button>
      </div>
    );
  }
  return quote.id === family.current.id && quote.status === 'draft' ? (
    <DraftEditor key={quote.id} family={family} />
  ) : (
    <LockedQuote quote={quote} family={family} />
  );
}

function TopBar({ quote, children }: { quote: Quote; children: ReactNode }) {
  const { t } = useI18n();
  const number = formatQuoteNumber(quote);
  const [isExporting, setIsExporting] = useState(false);
  usePageTitle(number);
  return (
    <div className="sticky top-0 z-10 -mx-4 mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 bg-slate-50 px-4 py-2 sm:-mx-6 sm:px-6">
      <Button
        variant="quiet"
        className="-ml-3"
        onClick={() => {
          navigate(LIST_HREF);
        }}
      >
        ← {t('quotes.title')}
      </Button>
      <h1 tabIndex={-1} className="text-sm font-semibold whitespace-nowrap tabular-nums">
        {number}
      </h1>
      <StatusBadge status={quote.status} expired={isExpired(quote, toLocalIsoDate(new Date()))} />
      <div className="ml-auto flex flex-wrap items-center gap-1">
        <MarginToggle />
        <Button
          variant="quiet"
          onClick={() => {
            window.print();
          }}
        >
          {t('editor.print')}
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            setIsExporting(true);
          }}
        >
          {t('clientFile.open')}
        </Button>
        {children}
      </div>
      {isExporting && (
        <ClientFileDialog
          quote={quote}
          onClose={() => {
            setIsExporting(false);
          }}
        />
      )}
    </div>
  );
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const { t } = useI18n();
  if (state.kind === 'failed') {
    return (
      <span role="alert" className="flex items-center gap-1 text-sm font-medium text-red-800">
        {t('editor.save.failed', { reason: state.reason })}
        <Button onClick={onRetry}>{t('app.retry')}</Button>
      </span>
    );
  }
  return <span className="px-2 text-sm text-slate-600">{t(`editor.save.${state.kind}`)}</span>;
}

function DraftEditor({ family }: { family: QuoteFamily }) {
  const { t } = useI18n();
  const stored = family.current;
  const [session] = useState(() => createEditSession(stored, workspace.saveDraft));
  const { quote, past, future, save } = useStore(session.store);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    session.adopt(stored);
  }, [session, stored]);

  // Nothing typed may get lost: save at once when the editor closes or the page goes away.
  useEffect(() => {
    const flush = () => void session.flush();
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const warnAboutUnsaved = (event: BeforeUnloadEvent) => {
      flush();
      if (session.store.getState().save.kind === 'failed') event.preventDefault();
    };
    document.addEventListener('visibilitychange', flushWhenHidden);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', warnAboutUnsaved);
    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', warnAboutUnsaved);
      flush();
    };
  }, [session]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      const key = event.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) session.redo();
        else session.undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [session]);

  const edit: Edit = (recipe, coalesceKey) => {
    // An "undo" offered for an earlier step would now undo the wrong one.
    if (useNotice.getState().notice?.action) clearNotice();
    session.edit(recipe, coalesceKey);
  };

  return (
    <>
      <TopBar quote={quote}>
        <SaveIndicator state={save} onRetry={() => void session.flush()} />
        <Button variant="quiet" disabled={past.length === 0} onClick={session.undo}>
          {t('common.undo')}
        </Button>
        <Button variant="quiet" disabled={future.length === 0} onClick={session.redo}>
          {t('common.redo')}
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            // Sending locks the stored version, so it has to be the one on screen.
            void session.flush().then((isSaved) => {
              if (isSaved) setIsSending(true);
            });
          }}
        >
          {t('detail.markAs.sent')}
        </Button>
      </TopBar>
      <EditorWorkspace quote={quote} initialView="edit">
        <EditorForm
          quote={quote}
          edit={edit}
          undo={() => {
            session.undo();
            clearNotice();
          }}
        />
      </EditorWorkspace>
      {isSending && (
        <SendDialog
          family={family}
          onClose={() => {
            setIsSending(false);
          }}
        />
      )}
    </>
  );
}

function LockedQuote({ quote, family }: { quote: Quote; family: QuoteFamily }) {
  const { t } = useI18n();
  const isCurrent = quote.id === family.current.id;
  return (
    <>
      <TopBar quote={quote}>
        {isCurrent &&
          allowedStatuses(quote.status).map(
            (status) =>
              status !== 'draft' && (
                <Button
                  key={status}
                  onClick={() => {
                    runAction(t, () => workspace.setStatus(quote.number, status));
                  }}
                >
                  {t(`detail.markAs.${status}`)}
                </Button>
              ),
          )}
      </TopBar>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sky-100 px-4 py-3 text-sm text-sky-950">
        <p className="font-medium">{t(isCurrent ? 'editor.locked' : 'editor.superseded')}</p>
        {isCurrent ? (
          <Button
            variant="primary"
            onClick={() => {
              runAction(
                t,
                () => workspace.revise(quote.number),
                (revision) => {
                  showNotice(
                    'success',
                    t('notice.created', { number: formatQuoteNumber(revision) }),
                  );
                  navigate(quoteHref(revision.id));
                },
              );
            }}
          >
            {t('editor.locked.revise')}
          </Button>
        ) : (
          <Button
            onClick={() => {
              navigate(quoteHref(family.current.id));
            }}
          >
            {t('editor.superseded.open')}
          </Button>
        )}
      </div>
      <EditorWorkspace key={quote.id} quote={quote} initialView="preview">
        <EditorForm quote={quote} edit={null} />
      </EditorWorkspace>
    </>
  );
}
