import { useLayoutEffect, useRef } from 'react';
import { toLocalIsoDate } from '../../domain/dates';
import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../../ui/Icon';
import { runAction } from '../../ui/notice';
import { useWorkspace, workspace } from '../workspace';

/** A quiet line, for when a backup is due. The dialog it opens has the warning about costs. */
export function BackupReminder({ onExport }: { onExport: () => void }) {
  const { t, formatDate } = useI18n();
  const lastBackupAt = useWorkspace((state) => state.backupReminder.lastBackupAt);
  const strip = useRef<HTMLElement>(null);

  // The buttons go away with the reminder, and whoever uses the keyboard should not go with them.
  useLayoutEffect(() => {
    const element = strip.current;
    return () => {
      if (!element?.contains(document.activeElement)) return;
      document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    };
  }, []);

  const link = 'min-h-8 font-semibold underline underline-offset-2';
  return (
    <aside
      ref={strip}
      aria-label={t('reminder.label')}
      className="border-b border-brand/15 bg-brand-tint text-sm text-brand"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 px-4 py-1 sm:px-6">
        <p className="flex items-center gap-2 py-1">
          <Icon name="archive" />
          {lastBackupAt === null
            ? t('reminder.none')
            : t('reminder.old', { date: formatDate(toLocalIsoDate(new Date(lastBackupAt))) })}
        </p>
        <button type="button" className={link} onClick={onExport}>
          {t('backup.export')}
        </button>
        <button
          type="button"
          className={link}
          onClick={() => {
            runAction(t, () => workspace.dismissBackupReminder());
          }}
        >
          {t('reminder.dismiss')}
        </button>
      </div>
    </aside>
  );
}
