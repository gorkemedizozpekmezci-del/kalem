import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { toLocalIsoDate } from '../../domain/dates';
import {
  allowedStatuses,
  groupFamilies,
  isExpired,
  type QuoteFamily,
} from '../../domain/lifecycle';
import { applyChoice } from '../../domain/editing';
import { applyConcession, type Concession } from '../../domain/negotiation';
import { formatQuoteNumber } from '../../domain/numbering';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Icon, type IconName } from '../../ui/Icon';
import { clearNotice, runAction, showNotice, useNotice } from '../../ui/notice';
import { LIST_HREF, navigate, quoteHref } from '../../ui/route';
import { usePageTitle } from '../../ui/usePageTitle';
import { useNegotiation } from '../negotiation/NegotiationDesk';
import { useOfferedCommands } from '../palette/page-commands';
import { usePresentation } from '../present/usePresentation';
import { ReplyDialog } from '../quotes/ReplyDialog';
import { SendDialog } from '../quotes/SendDialog';
import { STATUS_ICONS, StatusBadge } from '../quotes/StatusBadge';
import { useStatusChange } from '../quotes/useStatusChange';
import { useWorkspace, workspace } from '../workspace';
import { EditorForm } from './EditorForm';
import { EditorWorkspace } from './EditorWorkspace';
import { ExportMenu } from './ExportMenu';
import { MarginToggle } from '../privacy';
import { createEditSession, type Edit } from './session';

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
        <p className="text-stone-800">{t('editor.notFound')}</p>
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

/** The palette knows them by the same names as the buttons on the page. */
function useQuoteCommands(present: () => void, negotiate: (() => void) | null) {
  const { t } = useI18n();
  useOfferedCommands([
    ...(negotiate
      ? [{ id: 'desk', icon: 'negotiate' as const, label: t('desk.open'), run: negotiate }]
      : []),
    { id: 'present', icon: 'present', label: t('present.open'), run: present },
    {
      ...{ id: 'print', icon: 'print', label: t('editor.print') },
      run: () => {
        window.print();
      },
    },
  ]);
}

interface TopBarProps {
  quote: Quote;
  /** Next to the number: how the quote is doing. */
  state?: ReactNode;
  onPresent: () => void;
  /** The next step. */
  children: ReactNode;
}

function TopBar({ quote, state, onPresent, children }: TopBarProps) {
  const { t } = useI18n();
  const number = formatQuoteNumber(quote);
  usePageTitle(number);
  return (
    <div className="relative -mx-4 flex flex-wrap items-center gap-x-1 gap-y-1 border-b max-sm:gap-x-0.5 border-stone-200 bg-paper px-4 py-2 sm:-mx-6 sm:px-6">
      <Button
        variant="quiet"
        className="-ml-2 px-2!"
        aria-label={t('detail.back')}
        title={t('detail.back')}
        onClick={() => {
          navigate(LIST_HREF);
        }}
      >
        <Icon name="arrowLeft" />
      </Button>
      <h1
        tabIndex={-1}
        className="mr-2 text-sm font-semibold max-sm:mr-1 whitespace-nowrap tabular-nums"
      >
        {number}
      </h1>
      <StatusBadge status={quote.status} expired={isExpired(quote, toLocalIsoDate(new Date()))} />
      {state}
      <div className="ml-auto flex flex-wrap items-center gap-1">
        <MarginToggle isCompact />
        <ExportMenu quote={quote} onPresent={onPresent} />
        {children}
      </div>
    </div>
  );
}

function SaveFailure({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-2 bg-red-100 px-4 py-1.5 text-sm font-medium text-red-900 sm:-mx-6 sm:px-6"
    >
      {t('editor.save.failed', { reason })}
      <Button onClick={onRetry}>{t('app.retry')}</Button>
    </div>
  );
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

  const undo = () => {
    session.undo();
    clearNotice();
  };

  /** One undo step, however much changes with it. */
  const applyAgreed = (recipe: (draft: Quote) => Quote, notice: string) => {
    edit(recipe);
    showNotice('success', notice, { label: t('common.undo'), run: undo });
  };
  const [present, presentation] = usePresentation(quote, {
    label: t('present.apply'),
    run: (choice, close) => {
      close();
      applyAgreed((q) => applyChoice(q, choice), t('present.applied'));
    },
  });
  const desk = useNegotiation(quote, (concession, close) => {
    close();
    applyAgreed((q) => applyConcession(q, concession), t('desk.applied'));
  });
  useQuoteCommands(present, desk.open);

  const topBar = (
    <>
      {save.kind === 'failed' && (
        <SaveFailure reason={save.reason} onRetry={() => void session.flush()} />
      )}
      <TopBar
        quote={quote}
        onPresent={present}
        state={
          <>
            {save.kind !== 'failed' && (
              <span className="flex items-center px-1.5 text-xs text-stone-600">
                <Icon name={save.kind === 'saved' ? 'check' : 'more'} className="sm:hidden" />
                <span className="max-sm:sr-only">{t(`editor.save.${save.kind}`)}</span>
              </span>
            )}
            <HistoryButton
              icon="back"
              label={t('common.undo')}
              disabled={past.length === 0}
              onClick={session.undo}
            />
            <HistoryButton
              icon="forward"
              label={t('common.redo')}
              disabled={future.length === 0}
              onClick={session.redo}
            />
          </>
        }
      >
        <Button
          icon={STATUS_ICONS.sent}
          variant="main"
          className="max-sm:px-2.5! max-sm:[&>svg]:hidden sm:ml-1"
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
    </>
  );

  return (
    <>
      <EditorWorkspace
        quote={quote}
        edit={edit}
        topBar={topBar}
        desk={desk.button}
        initialView="edit"
      >
        <EditorForm quote={quote} edit={edit} undo={undo} />
      </EditorWorkspace>
      {presentation}
      {desk.view}
      {isSending && (
        <SendDialog
          family={family}
          isQuoteOpen
          onClose={() => {
            setIsSending(false);
          }}
        />
      )}
    </>
  );
}

function HistoryButton({ icon, label, ...button }: HistoryButtonProps) {
  return (
    <Button variant="quiet" className="px-2!" aria-label={label} title={label} {...button}>
      <Icon name={icon} />
    </Button>
  );
}
interface HistoryButtonProps {
  icon: IconName;
  label: string;
  disabled: boolean;
  onClick: () => void;
}

function LockedQuote({ quote, family }: { quote: Quote; family: QuoteFamily }) {
  const { t } = useI18n();
  const [isReading, setIsReading] = useState(false);
  const isCurrent = quote.id === family.current.id;
  const [setStatus, approval] = useStatusChange(quote);
  const openRevision = (revision: Quote) => {
    showNotice('success', t('notice.created', { number: formatQuoteNumber(revision) }));
    navigate(quoteHref(revision.id));
  };
  const [present, presentation] = usePresentation(
    quote,
    isCurrent
      ? {
          label: t('present.apply.revision'),
          run: (choice) => {
            runAction(
              t,
              () => workspace.reviseWith(quote.id, (draft) => applyChoice(draft, choice)),
              openRevision,
            );
          },
        }
      : null,
  );
  const topBar = (
    <TopBar quote={quote} onPresent={present}>
      {isCurrent &&
        allowedStatuses(quote.status).map(
          (status) =>
            status !== 'draft' && (
              <Button
                key={status}
                icon={STATUS_ICONS[status]}
                onClick={() => {
                  setStatus(status);
                }}
              >
                {t(`detail.markAs.${status}`)}
              </Button>
            ),
        )}
    </TopBar>
  );
  // Once it is approved, there is nothing left to negotiate.
  const canNegotiate = isCurrent && quote.status !== 'approved';
  const applyConceded = (concession: Concession) => {
    runAction(
      t,
      () => workspace.reviseWith(quote.id, (draft) => applyConcession(draft, concession)),
      openRevision,
    );
  };
  const desk = useNegotiation(quote, canNegotiate ? applyConceded : null);
  useQuoteCommands(present, desk.open);
  const banner = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brand-tint px-4 py-3 text-sm text-brand">
      <p className="font-medium">{t(isCurrent ? 'editor.locked' : 'editor.superseded')}</p>
      {isCurrent ? (
        <div className="flex flex-wrap gap-2">
          {quote.status === 'sent' && (
            <Button
              icon="reply"
              title={t('reply.open.hint')}
              onClick={() => {
                setIsReading(true);
              }}
            >
              {t('reply.open')}
            </Button>
          )}
          {desk.button}
          <Button
            icon="revision"
            variant="primary"
            onClick={() => {
              runAction(t, () => workspace.revise(quote.number), openRevision);
            }}
          >
            {t('editor.locked.revise')}
          </Button>
        </div>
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
  );
  return (
    <>
      <EditorWorkspace
        key={quote.id}
        quote={quote}
        edit={null}
        topBar={topBar}
        banner={banner}
        initialView="preview"
      >
        <EditorForm quote={quote} edit={null} />
      </EditorWorkspace>
      {presentation}
      {desk.view}
      {approval}
      {isReading && (
        <ReplyDialog
          openQuote={quote}
          onClose={() => {
            setIsReading(false);
          }}
          onApplied={(applied) => {
            navigate(quoteHref(applied.id));
          }}
        />
      )}
    </>
  );
}
