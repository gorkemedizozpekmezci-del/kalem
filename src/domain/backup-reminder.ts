/**
 * When to suggest a backup. The browser is the only place the data is in, and it may clear it, but
 * the suggestion should not get in the way: it waits for a week of work and can be put off.
 */
import { z } from 'zod';
import { isSample, reportSamples } from './samples';
import type { Workspace } from './workspace';

/** Of this browser only: it is neither a setting nor part of a backup. */
export const backupReminderSchema = z.object({
  /** When the file was handed to the browser, which does not say whether it was saved. */
  lastBackupAt: z.iso.datetime().nullable(),
  dismissedAt: z.iso.datetime().nullable(),
});
export type BackupReminder = z.infer<typeof backupReminderSchema>;

export const DEFAULT_BACKUP_REMINDER: BackupReminder = { lastBackupAt: null, dismissedAt: null };

export const FIRST_BACKUP_DAYS = 7;
export const NEXT_BACKUP_DAYS = 30;
export const DISMISSED_DAYS = 7;

const daysSince = (time: string, now: Date) => (now.getTime() - Date.parse(time)) / 86_400_000;

/** Times in the future come from a clock that was wrong, and must not silence anything. */
const isWithin = (time: string | null, days: number, now: Date) => {
  if (time === null) return false;
  const passed = daysSince(time, now);
  return passed >= 0 && passed < days;
};

/** Since when there has been work of the author, or `null` if there is only sample data. */
export function ownWorkSince(workspace: Workspace): string | null {
  const { quotes, clients, catalog, templates, jobs } = workspace;
  const isOwn = (record: { id: string }) => !isSample(record);
  const times = [
    ...quotes.filter(isOwn).map(({ createdAt }) => createdAt),
    ...[...clients.filter(isOwn), ...catalog.filter(isOwn), ...templates].map(
      ({ updatedAt }) => updatedAt,
    ),
  ];
  for (const { kind, ids } of reportSamples(workspace).changed) {
    const records = workspace[kind].filter(({ id }) => ids.includes(id));
    const numbers = quotes.filter(({ id }) => ids.includes(id)).map(({ number }) => number);
    // Sample quotes pretend to be older than they are, so only the last change counts.
    const [changedAt] = [...records, ...jobs.filter(({ id }) => numbers.includes(id))]
      .map(({ updatedAt }) => updatedAt)
      .toSorted()
      .slice(-1);
    if (changedAt !== undefined) times.push(changedAt);
  }
  return times.toSorted()[0] ?? null;
}

export function isBackupDue(workspace: Workspace, now: Date): boolean {
  const { lastBackupAt, dismissedAt } = workspace.backupReminder;
  if (isWithin(dismissedAt, DISMISSED_DAYS, now)) return false;
  if (isWithin(lastBackupAt, NEXT_BACKUP_DAYS, now)) return false;
  const since = ownWorkSince(workspace);
  if (since === null) return false;
  return lastBackupAt !== null || daysSince(since, now) >= FIRST_BACKUP_DAYS;
}
