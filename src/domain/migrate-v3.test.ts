import { describe, expect, it } from 'vitest';
import { parseBackup, planImport, resolveImport } from './backup';
import { NO_LINKS } from './client-links';
import { toClientQuote } from './client-quote';
import { librarySchemas } from './library';
import { storedQuoteSchema } from './migrate';
import { computePricing } from './pricing';
import { familyOf, matchReply, nextStep, readReply } from './reply';
import { fingerprintOf } from './reply-code';
import { countUntouched, reportSamples } from './samples';
import expected from './testing/v3/expected.json';
import replies from './testing/v3/replies.json';
import samples from './testing/v3/samples.json';
import workspaceFile from './testing/v3/workspace.json';
import { applyChanges, DEFAULT_SETTINGS, EMPTY_WORKSPACE } from './workspace';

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

/** Every field that was added later, as it has to be in what was written before. */
const ADDED = { packages: null, bank: null, acceptedPackageId: null, signatureDataUrl: null };

describe('a backup of v3.0.1', () => {
  it('imports completely', () => {
    expect(workspaceFile.version).toBe(2);
    const backup = open();
    expect(backup).toMatchObject({ version: 4, jobs: [] });
    backup.quotes.forEach((quote, index) => {
      const before = workspaceFile.quotes[index];
      expect(quote).toEqual({
        ...before,
        ...ADDED,
        schemaVersion: 4,
        sections: before?.sections.map((section) => ({
          ...section,
          items: section.items.map((item) => ({ ...item, packageIds: null })),
        })),
      });
    });
  });

  it('restores settings and library, with the defaults of what is new', () => {
    const restored = restore();
    const { settings, clients, catalog, templates } = workspaceFile;
    expect(restored.settings).toEqual({
      ...DEFAULT_SETTINGS,
      ...settings,
      profile: { ...settings.profile, bankAccounts: {}, signatureDataUrl: null },
    });
    expect(restored.clients).toEqual(clients.map((client) => ({ ...client, ...NO_LINKS })));
    expect(restored.catalog).toEqual(catalog);
    expect(restored.templates).toMatchObject([
      { id: templates[0]?.id, name: 'Site', packages: null },
    ]);
    expect(planImport(restored, open())).toMatchObject({ added: [], conflicts: [] });
  });

  it('gives clients the same document and the same amounts', () => {
    const quotes = open().quotes;
    expect(quotes).toHaveLength(Object.keys(expected).length);
    for (const quote of quotes) {
      const before = expected[quote.id as keyof typeof expected];
      expect(computePricing(quote).payable).toBe(before.payable);
      expect(toClientQuote(quote)).toEqual({
        ...before.client,
        signatureDataUrl: null,
        bank: null,
        packages: null,
      });
    }
  });
});

describe('files that v3.0.1 has sent to clients', () => {
  it('are still recognized', async () => {
    for (const quote of open().quotes) {
      const before = expected[quote.id as keyof typeof expected];
      expect(await fingerprintOf(toClientQuote(quote))).toBe(before.fingerprint);
    }
  });

  it.each([
    ['accept', 'approve', ['care']],
    ['acceptOther', 'revise', ['seo']],
    ['change', 'revise', ['seo']],
  ] as const)('are answered as before: %s', async (name, step, optionIds) => {
    const { quotes } = restore();
    const reply = readReply(`Merhaba,\n\n${replies[name]}\n`);
    if (typeof reply === 'string') throw new Error(reply);
    const matched = await matchReply(reply, quotes);
    expect(matched).toMatchObject({ quoteId: 'compact', optionIds });
    const family = familyOf(quotes, 'compact');
    expect(matched && family && nextStep(matched, family)).toBe(step);
  });
});

it('samples added by v3.0.1 can still be cleared', () => {
  const report = reportSamples({
    ...EMPTY_WORKSPACE,
    quotes: samples.quotes.map((quote) => storedQuoteSchema.parse(quote)),
    clients: samples.clients.map((client) => librarySchemas.clients.parse(client)),
    catalog: samples.catalog.map((item) => librarySchemas.catalog.parse(item)),
  });
  expect(report.changed).toEqual([]);
  expect(countUntouched(report)).toBe(4 + samples.clients.length + samples.catalog.length);
});
