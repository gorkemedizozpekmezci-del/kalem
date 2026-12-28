import { describe, expect, it } from 'vitest';
import { createWorkspaceBackup, parseBackup, planImport, resolveImport } from './backup';
import { NO_LINKS } from './client-links';
import { toClientQuote } from './client-quote';
import { librarySchemas } from './library';
import { storedQuoteSchema } from './migrate';
import { computePricing } from './pricing';
import { familyOf, matchReply, nextStep, readReply } from './reply';
import { fingerprintOf } from './reply-code';
import { countUntouched, reportSamples } from './samples';
import expected from './testing/v4/expected.json';
import replies from './testing/v4/replies.json';
import samples from './testing/v4/samples.json';
import workspaceFile from './testing/v4/workspace.json';
import { applyChanges, EMPTY_WORKSPACE } from './workspace';
import type { Job } from './job';

const context = { newId: () => 'unused', year: 2026 };

function open(file: unknown = workspaceFile) {
  const parsed = parseBackup(JSON.stringify(file));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
  return parsed.backup;
}
const restore = () => {
  const { changes } = resolveImport(EMPTY_WORKSPACE, open(), new Map(), context);
  return applyChanges(EMPTY_WORKSPACE, changes);
};

describe('a backup of v4.0.1', () => {
  it('imports completely, with nothing but the new fields added', () => {
    const { format, version, kind, exportedAt, containsInternalCosts, ...before } = workspaceFile;
    expect([format, version, kind, containsInternalCosts]).toEqual([
      'kalem-backup',
      3,
      'workspace',
      true,
    ]);
    const { settings } = before;
    const restored = restore();
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect({ ...restored, quotes: restored.quotes.toSorted(byId) }).toEqual({
      ...before,
      quotes: before.quotes
        .map((quote) => ({ ...quote, schemaVersion: 4, signatureDataUrl: null }))
        .toSorted(byId),
      clients: before.clients.map((client) => ({ ...client, ...NO_LINKS })),
      settings: { ...settings, profile: { ...settings.profile, signatureDataUrl: null } },
      backupReminder: { lastBackupAt: exportedAt, dismissedAt: null },
    });
  });

  it('is found unchanged the second time, and again after a round trip', () => {
    const restored = restore();
    for (const file of [open(), open(createWorkspaceBackup(restored, workspaceFile.exportedAt))]) {
      expect(planImport(restored, file)).toMatchObject({ added: [], conflicts: [] });
      const { summary } = resolveImport(restored, file, new Map(), context);
      expect(summary).toMatchObject({ library: { added: 0, replaced: 0, kept: 0 }, linked: 0 });
    }
  });

  it('gives clients the same document and the same amounts', () => {
    const quotes = open().quotes;
    expect(quotes).toHaveLength(Object.keys(expected).length);
    for (const quote of quotes) {
      const before = expected[quote.id as keyof typeof expected];
      expect(computePricing(quote).payable).toBe(before.payable);
      // The only thing that is new. Nobody has a signature yet.
      expect(toClientQuote(quote)).toEqual({ ...before.client, signatureDataUrl: null });
    }
  });
});

describe('files that v4.0.1 has sent to clients', () => {
  it('are still recognized', async () => {
    for (const quote of open().quotes) {
      const before = expected[quote.id as keyof typeof expected];
      expect(await fingerprintOf(toClientQuote(quote))).toBe(before.fingerprint);
    }
  });

  it.each([
    ['accept', 'approve', 'packaged', 'standart', 0],
    ['acceptOther', 'revise', 'packaged', 'kapsamlı', 1],
    ['change', 'revise', 'packaged', 'kapsamlı', 1],
    ['withoutPackages', 'revise', 'compact', null, 2],
  ] as const)('are answered as before: %s', async (name, step, quoteId, packageId, options) => {
    const { quotes } = restore();
    const reply = readReply(`Merhaba,\n\n${replies[name]}\n`);
    if (typeof reply === 'string') throw new Error(reply);
    const matched = await matchReply(reply, quotes);
    expect(matched).toMatchObject({ quoteId, packageId });
    expect(matched?.optionIds).toHaveLength(options);
    const family = familyOf(quotes, quoteId);
    expect(matched && family && nextStep(matched, family)).toBe(step);
  });
});

it('samples added by v4.0.1 can still be cleared', () => {
  const report = reportSamples({
    ...EMPTY_WORKSPACE,
    quotes: samples.quotes.map((quote) => storedQuoteSchema.parse(quote)),
    jobs: samples.jobs as Job[],
    clients: samples.clients.map((client) => librarySchemas.clients.parse(client)),
    catalog: samples.catalog.map((item) => librarySchemas.catalog.parse(item)),
  });
  expect(report.changed).toEqual([]);
  expect(countUntouched(report)).toBe(5 + samples.clients.length + samples.catalog.length);
});
