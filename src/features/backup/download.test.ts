import { describe, expect, it } from 'vitest';
import { createWorkspaceBackup, type Backup } from '../../domain/backup';
import { buildQuote } from '../../domain/testing/builders';
import { DEFAULT_SETTINGS } from '../../domain/workspace';
import { backupFileName } from './download';

const workspaceBackup = createWorkspaceBackup(
  { quotes: [], settings: DEFAULT_SETTINGS, counters: {} },
  new Date(2026, 5, 1, 0, 30).toISOString(),
);
const quoteBackup = (number: string): Backup => ({
  format: 'kalem-backup',
  version: 1,
  kind: 'quote',
  exportedAt: workspaceBackup.exportedAt,
  containsInternalCosts: true,
  quotes: [buildQuote({ number })],
});

describe('backupFileName', () => {
  it('uses the local date for a workspace and the number for a quote', () => {
    expect(backupFileName(workspaceBackup)).toBe('kalem-2026-06-01.json');
    expect(backupFileName(quoteBackup('İŞ-2026-001'))).toBe('kalem-İŞ-2026-001.json');
  });

  it('keeps path characters from imported numbers out', () => {
    expect(backupFileName(quoteBackup('../a:b\\c'))).toBe('kalem-_a_b_c.json');
  });
});
