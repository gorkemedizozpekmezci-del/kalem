import { useEffect, useMemo, useRef, useState } from 'react';
import { ExportDialog } from '../features/backup/ExportDialog';
import { ImportDialog } from '../features/backup/ImportDialog';
import { EditorPage } from '../features/editor/EditorPage';
import { QuotesPage } from '../features/quotes/QuotesPage';
import { SettingsDialog } from '../features/settings/SettingsDialog';
import { useWorkspace, workspace } from '../features/workspace';
import { createI18n, detectLanguage } from '../i18n';
import { I18nContext, useI18n } from '../i18n/useI18n';
import { Button } from '../ui/Button';
import { clearNotice, useNotice } from '../ui/notice';
import { useRoute } from '../ui/route';

function loadWorkspace() {
  workspace.load().catch(() => undefined); // The failure is shown through `phase`.
}

export function App() {
  const language = useWorkspace((state) => state.settings.uiLanguage);
  const i18n = useMemo(
    () => createI18n(language ?? detectLanguage(navigator.languages)),
    [language],
  );

  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n]);

  useEffect(() => {
    loadWorkspace();
    return workspace.followExternalChanges();
  }, []);

  return (
    <I18nContext value={i18n}>
      <Shell />
    </I18nContext>
  );
}

function Shell() {
  const { t } = useI18n();
  const phase = useWorkspace((state) => state.phase);
  const unreadableCount = useWorkspace((state) => state.unreadableCount);
  const hasQuotes = useWorkspace((state) => state.quotes.length > 0);
  const route = useRoute();
  const mainRef = useRef<HTMLElement>(null);
  const shownRoute = useRef(window.location.hash);
  const routeKey = route.page === 'quote' ? route.id : route.page;
  const [dialog, setDialog] = useState<'import' | 'export' | 'settings' | null>(null);
  const openDialog = (next: typeof dialog) => () => {
    setDialog(next);
  };
  const closeDialog = openDialog(null);

  // A new page starts at its heading, for keyboards and screen readers as well. Not on first load.
  useEffect(() => {
    if (shownRoute.current === window.location.hash) return;
    shownRoute.current = window.location.hash;
    mainRef.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [routeKey]);

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div
          className={`mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-6 ${route.page === 'quote' ? 'max-w-[110rem]' : 'max-w-6xl'}`}
        >
          <p className="text-lg font-semibold tracking-tight text-brand">{t('app.name')}</p>
          {phase === 'ready' && (
            <nav className="-mr-3 flex flex-wrap">
              <Button variant="quiet" onClick={openDialog('import')}>
                {t('backup.import')}
              </Button>
              <Button variant="quiet" disabled={!hasQuotes} onClick={openDialog('export')}>
                {t('backup.export')}
              </Button>
              <Button variant="quiet" onClick={openDialog('settings')}>
                {t('settings.title')}
              </Button>
            </nav>
          )}
        </div>
      </header>

      <main
        ref={mainRef}
        className={`mx-auto px-4 py-6 sm:px-6 ${route.page === 'quote' ? 'max-w-[110rem]' : 'max-w-6xl'}`}
      >
        {phase === 'loading' && <p className="text-slate-700">{t('app.loading')}</p>}
        {phase === 'failed' && (
          <div role="alert" className="mx-auto max-w-md py-20 text-center">
            <h1 className="text-2xl font-semibold">{t('app.loadFailed.title')}</h1>
            <p className="mt-2 text-slate-700">{t('app.loadFailed.body')}</p>
            <Button variant="primary" className="mt-6" onClick={loadWorkspace}>
              {t('app.retry')}
            </Button>
          </div>
        )}
        {phase === 'ready' && (
          <>
            {unreadableCount > 0 && (
              <p className="mb-4 rounded-md bg-amber-100 px-4 py-2.5 text-sm text-amber-950">
                {t('app.unreadable', { count: unreadableCount })}
              </p>
            )}
            {route.page === 'quote' ? (
              <EditorPage id={route.id} />
            ) : (
              <QuotesPage onImport={openDialog('import')} />
            )}
          </>
        )}
      </main>

      <NoticeBar />
      {dialog === 'import' && <ImportDialog onClose={closeDialog} />}
      {dialog === 'export' && <ExportDialog onClose={closeDialog} />}
      {dialog === 'settings' && <SettingsDialog onClose={closeDialog} />}
    </>
  );
}

function NoticeBar() {
  const { t } = useI18n();
  const notice = useNotice((state) => state.notice);
  return (
    // Always in the page, so that screen readers announce text that appears in it.
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-20 flex justify-center"
    >
      {notice && (
        <div
          className={`pointer-events-auto flex max-w-2xl items-center gap-2 rounded-lg py-2 pr-2 pl-4 text-sm text-white shadow-lg ${notice.kind === 'error' ? 'bg-red-800' : 'bg-slate-800'}`}
        >
          <span>{notice.text}</span>
          {notice.action && <Button onClick={notice.action.run}>{notice.action.label}</Button>}
          <Button variant="onDark" onClick={clearNotice}>
            {t('common.close')}
          </Button>
        </div>
      )}
    </div>
  );
}
