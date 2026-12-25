import type { Backup } from '../../domain/backup';
import { toLocalIsoDate } from '../../domain/dates';
import { downloadFile } from '../../ui/download';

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
  downloadFile(fileName, JSON.stringify(backup, null, 2), 'application/json');
  return fileName;
}
