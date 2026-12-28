import { describe, expect, it } from 'vitest';
import { isBackupDue, ownWorkSince, type BackupReminder } from './backup-reminder';
import { createWorkspaceBackup, resolveImport } from './backup';
import { addSamples } from './samples';
import { buildCatalogItem, buildClient, buildQuote, buildTemplate } from './testing/builders';
import { applyChanges, EMPTY_WORKSPACE, type Workspace } from './workspace';

const NOW = new Date('2026-06-30T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const withQuote = (age: number): Workspace => ({
  ...EMPTY_WORKSPACE,
  quotes: [buildQuote({ createdAt: daysAgo(age), updatedAt: daysAgo(0) })],
});
const due = (workspace: Workspace, reminder: Partial<BackupReminder> = {}) =>
  isBackupDue(
    { ...workspace, backupReminder: { ...EMPTY_WORKSPACE.backupReminder, ...reminder } },
    NOW,
  );
const sampled = applyChanges(
  EMPTY_WORKSPACE,
  addSamples(EMPTY_WORKSPACE, 'tr', new Date(daysAgo(20))),
);

describe('the backup reminder', () => {
  it('waits for a week of work before the first backup', () => {
    expect(due(EMPTY_WORKSPACE)).toBe(false);
    expect(due(withQuote(0))).toBe(false);
    expect(due(withQuote(6.9))).toBe(false);
    expect(due(withQuote(7))).toBe(true);
  });

  it('comes back a month after the last backup', () => {
    expect(due(withQuote(90), { lastBackupAt: daysAgo(29.9) })).toBe(false);
    expect(due(withQuote(90), { lastBackupAt: daysAgo(30) })).toBe(true);
    // Even if everything that was in it has been deleted since.
    expect(due(withQuote(1), { lastBackupAt: daysAgo(30) })).toBe(true);
    expect(due(EMPTY_WORKSPACE, { lastBackupAt: daysAgo(90) })).toBe(false);
  });

  it('is quiet for a week after it was dismissed', () => {
    expect(due(withQuote(90), { dismissedAt: daysAgo(6.9) })).toBe(false);
    expect(due(withQuote(90), { dismissedAt: daysAgo(7) })).toBe(true);
    expect(due(withQuote(90), { lastBackupAt: daysAgo(40), dismissedAt: daysAgo(1) })).toBe(false);
  });

  it('is not silenced by a clock that was wrong', () => {
    expect(due(withQuote(90), { dismissedAt: daysAgo(-300) })).toBe(true);
    expect(due(withQuote(90), { lastBackupAt: daysAgo(-300) })).toBe(true);
  });

  it.each([
    ['client', { clients: [buildClient({}, { updatedAt: daysAgo(8) })] }],
    ['catalog item', { catalog: [buildCatalogItem({ updatedAt: daysAgo(8) })] }],
    ['template', { templates: [buildTemplate({ updatedAt: daysAgo(8) })] }],
  ])('counts a %s as work, too', (_, records) => {
    expect(due({ ...EMPTY_WORKSPACE, ...records })).toBe(true);
  });

  it('leaves untouched samples out', () => {
    expect(ownWorkSince(sampled)).toBeNull();
    expect(due(sampled)).toBe(false);
  });

  it('counts a sample from the day it was changed', () => {
    const change = (days: number): Workspace => ({
      ...sampled,
      quotes: sampled.quotes.map((quote, index) =>
        index === 0 ? { ...quote, title: 'Mine', updatedAt: daysAgo(days) } : quote,
      ),
    });
    expect(ownWorkSince(change(3))).toBe(daysAgo(3));
    expect(due(change(3))).toBe(false);
    expect(due(change(8))).toBe(true);

    const [job, ...otherJobs] = sampled.jobs;
    if (!job) throw new Error('No sample job');
    const noted = { ...job, completedOn: null, updatedAt: daysAgo(2) };
    expect(ownWorkSince({ ...sampled, jobs: [noted, ...otherJobs] })).toBe(daysAgo(2));

    const [client, ...others] = sampled.clients;
    if (!client) throw new Error('No sample client');
    const renamed = { ...client, party: { ...client.party, phone: '1' }, updatedAt: daysAgo(4) };
    expect(ownWorkSince({ ...sampled, clients: [renamed, ...others] })).toBe(daysAgo(4));
  });
});

describe('backups and the reminder', () => {
  const context = { newId: () => 'new', year: 2026 };

  it('leave it out of the file', () => {
    const workspace = {
      ...withQuote(1),
      backupReminder: { lastBackupAt: null, dismissedAt: NOW.toISOString() },
    };
    const backup = createWorkspaceBackup(workspace, daysAgo(0));
    expect(JSON.stringify(backup)).not.toMatch(/reminder|dismissedAt|lastBackupAt/i);
  });

  it('know the file an empty workspace was restored from, and no other', () => {
    const backup = createWorkspaceBackup(withQuote(90), daysAgo(3));
    const restored = applyChanges(
      EMPTY_WORKSPACE,
      resolveImport(EMPTY_WORKSPACE, backup, new Map(), context).changes,
    );
    expect(restored.backupReminder.lastBackupAt).toBe(daysAgo(3));
    expect(isBackupDue(restored, NOW)).toBe(false);

    const own = {
      ...withQuote(20),
      quotes: [buildQuote({ number: 'OWN-1', createdAt: daysAgo(20) })],
    };
    expect(resolveImport(own, backup, new Map(), context).changes.backupReminder).toBeUndefined();
  });
});
