import { createQuoteBackup, createWorkspaceBackup } from '../../domain/backup';
import type { QuoteFamily } from '../../domain/lifecycle';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { showNotice } from '../../ui/notice';
import { workspace } from '../workspace';
import { downloadBackup } from './download';

interface ExportDialogProps {
  /** Exports a single quote when given, the whole workspace otherwise. */
  family?: QuoteFamily;
  onClose: () => void;
}

export function ExportDialog({ family, onClose }: ExportDialogProps) {
  const { t } = useI18n();

  const download = () => {
    const exportedAt = new Date().toISOString();
    const file = downloadBackup(
      family
        ? createQuoteBackup(family, workspace.store.getState().jobs, exportedAt)
        : createWorkspaceBackup(workspace.store.getState(), exportedAt),
    );
    // The file is there already, so a failure here is no reason to alarm anybody.
    if (!family) workspace.noteBackup(exportedAt).catch(() => undefined);
    showNotice('success', t('notice.exported', { file }));
    onClose();
  };

  return (
    <Dialog
      title={
        family ? t('export.title.quote', { number: family.number }) : t('export.title.workspace')
      }
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button icon="backup" variant="primary" onClick={download}>
            {t('export.download')}
          </Button>
        </>
      }
    >
      <p className="rounded-md bg-amber-100 px-3 py-2.5 font-semibold text-amber-950">
        {t('export.warning')}
      </p>
      <p className="mt-3">{t(family ? 'export.body.quote' : 'export.body.workspace')}</p>
    </Dialog>
  );
}
