import type { Backup } from '../../domain/backup';
import { toLocalIsoDate } from '../../domain/dates';

/** Quote numbers can come from imported files, so anything unusual is kept out of file names. */
export function backupFileName(backup: Backup): string {
  const subject =
    backup.kind === 'workspace'
      ? toLocalIsoDate(new Date(backup.exportedAt))
      : (backup.quotes[0]?.number ?? '');
  return `kalem-${subject.replace(/[^\p{L}\p{N}-]+/gu, '_')}.json`;
}

export function downloadBackup(backup: Backup): string {
  const fileName = backupFileName(backup);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoking right away can cancel the download in some browsers.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
  return fileName;
}
