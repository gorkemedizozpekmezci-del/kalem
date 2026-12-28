import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackupReminder } from '../features/backup/BackupReminder';
import { ExportDialog } from '../features/backup/ExportDialog';
import { ImportDialog } from '../features/backup/ImportDialog';
import { ClientPage } from '../features/client/ClientPage';
import { ComparePage } from '../features/compare/ComparePage';
import { EditorPage } from '../features/editor/EditorPage';
import { JobPage } from '../features/job/JobPage';
import { CatalogDialog } from '../features/library/EntryDialogs';
import { LibraryPage } from '../features/library/LibraryPage';
import { OverviewPage } from '../features/overview/OverviewPage';
import { CommandPalette } from '../features/palette/CommandPalette';
import { isApple, usePaletteShortcut } from '../features/palette/shortcut';
import type { PaletteTargets } from '../features/palette/usePaletteEntries';
import { PaymentsPage } from '../features/payments/PaymentsPage';
import { MarginToggle } from '../features/privacy';
import { showInList } from '../features/quotes/list-view';
import { NewQuoteDialog } from '../features/quotes/NewQuoteDialog';
import { QuotesPage } from '../features/quotes/QuotesPage';
import { ReplyDialog } from '../features/quotes/ReplyDialog';
import { ReportDialog } from '../features/reports/ReportDialog';
import { SampleBar } from '../features/samples/SampleBar';
import { SettingsDialog } from '../features/settings/SettingsDialog';
import { useWorkspace, workspace } from '../features/workspace';
import { isBackupDue } from '../domain/backup-reminder';
import type { CatalogItem } from '../domain/library';
import { isWorkspaceEmpty } from '../domain/workspace';
import { createI18n, detectLanguage } from '../i18n';
import { I18nContext, useI18n } from '../i18n/useI18n';
import { Button } from '../ui/Button';
import { Icon, Logo, type IconName } from '../ui/Icon';
import { LanguageToggle } from '../ui/LanguageToggle';
import { clearNotice, runAction, useNotice } from '../ui/notice';
import { NavLink } from '../ui/NavLink';
import { Popover, PopoverChoice } from '../ui/Popover';
import { libraryHref, LIST_HREF, navigate, OVERVIEW_HREF, quoteHref, useRoute } from '../ui/route';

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

/** One at a time, whatever page is behind it. */
type ShellDialog =
  | 'palette'
  | 'new'
  | 'reply'
  | 'report'
  | 'profit'
  | 'import'
  | 'export'
  | 'settings'
  | { templateId: string }
  | { item: CatalogItem };

interface HeaderActionProps {
  icon: IconName;
  label: string;
  onClick: () => void;
}

/** Only the icon where there is no room for words; the words stay for screen readers. */
function HeaderAction({ label, ...button }: HeaderActionProps) {
  return (
    <Button variant="quiet" className="max-lg:px-2!" title={label} {...button}>
      <span className="max-lg:sr-only">{label}</span>
    </Button>
  );
}

function Shell() {
  const { t } = useI18n();
  const phase = useWorkspace((state) => state.phase);
  const unreadableCount = useWorkspace((state) => state.unreadableCount);
  const isOutdated = useWorkspace((state) => state.isOutdated);
  const isEmpty = useWorkspace(isWorkspaceEmpty);
  const remindsOfBackup = useWorkspace((state) => isBackupDue(state, new Date()));
  const route = useRoute();
  const mainRef = useRef<HTMLElement>(null);
  const shownRoute = useRef(window.location.hash);
  // Choosing other revisions stays on the page, so the focus stays on the choice.
  const routeKey = route.page === 'compare' ? route.page : Object.values(route).join('/');
  const [dialog, setDialog] = useState<ShellDialog | null>(null);
  const openDialog = (next: ShellDialog | null) => () => {
    setDialog(next);
  };
  const [targets] = useState((): PaletteTargets => ({
    createQuote: (template) => {
      setDialog(template ? { templateId: template.id } : 'new');
    },
    readReply: openDialog('reply'),
    report: (report) => {
      setDialog(report ?? 'report');
    },
    exportBackup: openDialog('export'),
    importBackup: openDialog('import'),
    settings: openDialog('settings'),
    catalogItem: (item) => {
      setDialog({ item });
    },
  }));
  const openPalette = useCallback(() => {
    if (workspace.store.getState().phase === 'ready') setDialog('palette');
  }, []);
  usePaletteShortcut(openPalette);
  const closeDialog = openDialog(null);
  const shortcut = isApple() ? '⌘K' : 'Ctrl K';

  // A new page starts at its heading, for keyboards and screen readers as well. Not on first load.
  useEffect(() => {
    if (shownRoute.current === window.location.hash) return;
    shownRoute.current = window.location.hash;
    mainRef.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [routeKey]);

  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div
          className={`relative mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-2 pb-1 sm:py-2 sm:px-6 ${route.page === 'quote' ? 'max-w-[110rem]' : 'max-w-6xl'}`}
        >
          <p className="flex items-center gap-2 text-lg font-bold text-brand">
            <Logo />
            {/* On the narrowest screens the logo is enough, so that the buttons fit next to it. */}
            <span className="max-[22rem]:sr-only">{t('app.name')}</span>
          </p>
          {phase === 'ready' && (
            <>
              {/* In a row of its own on narrow screens, but always next in the reading order. */}
              <nav
                aria-label={t('nav.main')}
                className="order-last -mx-3 flex basis-full sm:order-none sm:mx-0 sm:mr-auto sm:basis-auto"
              >
                <NavLink icon="document" href={LIST_HREF} isCurrent={route.page === 'list'}>
                  {t('quotes.title')}
                </NavLink>
                <NavLink
                  icon="library"
                  href={libraryHref('clients')}
                  isCurrent={route.page === 'library' || route.page === 'client'}
                >
                  {t('library.title')}
                </NavLink>
                <NavLink icon="chart" href={OVERVIEW_HREF} isCurrent={route.page === 'overview'}>
                  {t('overview.title')}
                </NavLink>
              </nav>
              <div className="flex items-center">
                <Button
                  variant="quiet"
                  icon="search"
                  className="max-lg:px-2!"
                  title={`${t('palette.title')} (${shortcut})`}
                  aria-keyshortcuts={isApple() ? 'Meta+K' : 'Control+K'}
                  onClick={openPalette}
                >
                  <span className="max-lg:sr-only">{t('palette.open')}</span>
                  <kbd
                    aria-hidden="true"
                    className="rounded border border-stone-300 px-1 font-sans text-xs text-stone-600 max-xl:hidden pointer-coarse:hidden"
                  >
                    {shortcut}
                  </kbd>
                </Button>
                {/* The editor has its own, in the bar that stays in view. */}
                {route.page !== 'quote' && <MarginToggle isCompact />}
                <Popover
                  className="text-stone-700 max-lg:px-2!"
                  title={t('backup.menu')}
                  label={
                    <>
                      <Icon name="archive" />
                      <span className="max-lg:sr-only">{t('backup.menu')}</span>
                    </>
                  }
                >
                  <div className="sm:w-72">
                    <PopoverChoice
                      icon="backup"
                      label={t('backup.export')}
                      hint={t('backup.export.hint')}
                      disabled={isEmpty}
                      onClick={openDialog('export')}
                    />
                    <PopoverChoice
                      icon="import"
                      label={t('backup.import')}
                      hint={t('backup.import.hint')}
                      onClick={openDialog('import')}
                    />
                  </div>
                </Popover>
                <HeaderAction
                  icon="settings"
                  label={t('settings.title')}
                  onClick={openDialog('settings')}
                />
                <div className="ml-1">
                  <LanguageToggle
                    onChange={(uiLanguage) => {
                      runAction(t, () => workspace.updateSettings({ uiLanguage }));
                    }}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </header>
      {/* One at a time: the samples can wait until the reminder was answered. */}
      {phase === 'ready' &&
        (remindsOfBackup ? <BackupReminder onExport={openDialog('export')} /> : <SampleBar />)}

      <main
        ref={mainRef}
        className={`mx-auto px-4 py-6 sm:px-6 ${route.page === 'quote' ? 'max-w-[110rem]' : 'max-w-6xl'}`}
      >
        {phase === 'loading' && <p className="text-stone-700">{t('app.loading')}</p>}
        {phase === 'blocked' && (
          <div role="alert" className="mx-auto max-w-md py-20 text-center">
            <h1 className="text-2xl font-semibold">{t('app.blocked.title')}</h1>
            <p className="mt-2 text-stone-700">{t('app.blocked.body')}</p>
          </div>
        )}
        {phase === 'failed' && (
          <div role="alert" className="mx-auto max-w-md py-20 text-center">
            <h1 className="text-2xl font-semibold">{t('app.loadFailed.title')}</h1>
            <p className="mt-2 text-stone-700">{t('app.loadFailed.body')}</p>
            <Button variant="primary" className="mt-6" onClick={loadWorkspace}>
              {t('app.retry')}
            </Button>
          </div>
        )}
        {phase === 'ready' && (
          <>
            {isOutdated && (
              <div
                role="alert"
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-amber-100 px-4 py-2.5 text-sm text-amber-950"
              >
                <p>{t('app.outdated')}</p>
                <Button
                  onClick={() => {
                    window.location.reload();
                  }}
                >
                  {t('app.reload')}
                </Button>
              </div>
            )}
            {unreadableCount > 0 && (
              <p className="mb-4 rounded-md bg-amber-100 px-4 py-2.5 text-sm text-amber-950">
                {t('app.unreadable', { count: unreadableCount })}
              </p>
            )}
            {route.page === 'quote' && <EditorPage id={route.id} />}
            {route.page === 'payments' && <PaymentsPage number={route.number} />}
            {route.page === 'job' && <JobPage number={route.number} />}
            {route.page === 'library' && <LibraryPage key={route.tab} tab={route.tab} />}
            {route.page === 'client' && <ClientPage key={route.id} id={route.id} />}
            {route.page === 'compare' && (
              <ComparePage beforeId={route.beforeId} afterId={route.afterId} />
            )}
            {route.page === 'overview' && <OverviewPage />}
            {route.page === 'list' && (
              <QuotesPage
                onCreate={openDialog('new')}
                onReadReply={openDialog('reply')}
                onImport={openDialog('import')}
              />
            )}
          </>
        )}
      </main>
      {phase === 'ready' && (
        <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-2 px-4 pt-2 pb-6 text-center text-xs text-stone-600 sm:px-6">
          <p>{t('app.localOnly')}</p>
          {!isEmpty && (
            <button
              type="button"
              className="min-h-6 font-medium text-brand underline underline-offset-2"
              onClick={openDialog('export')}
            >
              {t('backup.export')}
            </button>
          )}
        </footer>
      )}

      <NoticeBar />
      {dialog === 'palette' && <CommandPalette targets={targets} onClose={closeDialog} />}
      {(dialog === 'new' || (typeof dialog === 'object' && dialog && 'templateId' in dialog)) && (
        <NewQuoteDialog
          templateId={typeof dialog === 'object' ? dialog.templateId : undefined}
          onClose={closeDialog}
        />
      )}
      {typeof dialog === 'object' && dialog && 'item' in dialog && (
        <CatalogDialog item={dialog.item} onClose={closeDialog} />
      )}
      {dialog === 'reply' && (
        <ReplyDialog
          onClose={closeDialog}
          onApplied={(quote) => {
            showInList(quote.number);
            navigate(quote.status === 'draft' ? quoteHref(quote.id) : LIST_HREF);
          }}
        />
      )}
      {(dialog === 'report' || dialog === 'profit') && (
        <ReportDialog
          initialReport={dialog === 'profit' ? 'profit' : 'quotes'}
          onClose={closeDialog}
        />
      )}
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
          className={`pointer-events-auto flex max-w-2xl items-center gap-2 rounded-lg py-2 pr-2 pl-4 text-sm text-white shadow-lg ${notice.kind === 'error' ? 'bg-red-800' : 'bg-stone-800'}`}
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
