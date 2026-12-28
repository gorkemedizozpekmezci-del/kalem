import { describe, expect, it } from 'vitest';
import { parseBackup, planImport, resolveImport } from './backup';
import { computePricing } from './pricing';
import type { Quote } from './quote';
import quoteFile from './testing/v1/quote.json';
import workspaceFile from './testing/v1/workspace.json';
import { applyChanges, EMPTY_WORKSPACE } from './workspace';

const context = { newId: () => 'unused', year: 2026 };
const open = (file: unknown) => {
  const parsed = parseBackup(JSON.stringify(file));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
  return parsed.backup;
};

/** What v1.0.0 would show again: everything except the fields that later versions added. */
function withoutLaterFields(quote: Quote) {
  const { sentAt, decidedAt, packages, bank, acceptedPackageId, signatureDataUrl, brand, ...rest } =
    quote;
  const { design, ...v1Brand } = brand;
  const sections = quote.sections.map((section) => ({
    ...section,
    items: section.items.map(({ packageIds, ...item }) => {
      expect(packageIds).toBeNull();
      return item;
    }),
  }));
  return {
    added: { sentAt, decidedAt, design, packages, bank, acceptedPackageId, signatureDataUrl },
    v1: { ...rest, schemaVersion: 1, brand: v1Brand, sections },
  };
}

describe('files written by v1.0.0', () => {
  it.each([
    ['workspace', workspaceFile],
    ['single quote', quoteFile],
  ])('import completely: %s', (_, file) => {
    const backup = open(file);
    expect(file.version).toBe(1);
    expect(backup.version).toBe(4);
    expect(backup.quotes).toHaveLength(file.quotes.length);
    backup.quotes.forEach((quote, index) => {
      const { added, v1 } = withoutLaterFields(quote);
      expect(v1).toEqual(file.quotes[index]);
      // Unknown, so not guessed from `updatedAt`.
      expect(added).toEqual({
        ...{ sentAt: null, decidedAt: null, design: 'classic' },
        ...{ packages: null, bank: null, acceptedPackageId: null, signatureDataUrl: null },
      });
    });
  });

  it('restore a whole workspace, and find nothing new the second time', () => {
    const backup = open(workspaceFile);
    const { changes, summary } = resolveImport(EMPTY_WORKSPACE, backup, new Map(), context);
    const restored = applyChanges(EMPTY_WORKSPACE, changes);
    expect(summary.added).toBe(5);
    expect(restored.settings.profile.sender.company).toBe('Atölye Kuzey');
    expect(restored.counters).toEqual({ 'TKL-2026': 14 });

    const again = planImport(restored, open(workspaceFile));
    expect(again).toMatchObject({ added: [], conflicts: [] });
    expect(planImport(restored, open(quoteFile)).unchanged).toHaveLength(1);
  });

  it('keep the totals v1.0.0 calculated', () => {
    const payable = Object.fromEntries(
      open(workspaceFile).quotes.map((quote) => [
        `${quote.number}/${quote.revision}`,
        computePricing(quote).payable,
      ]),
    );
    // Read from the quote list of the running v1.0.0 app.
    expect(payable).toMatchObject({
      'TKL-2026-014/1': 11_856_00,
      'TKL-2026-013/1': 305_760_00,
      'TKL-2026-012/2': 8_208_00,
      'TKL-2026-011/1': 230_400_00,
      'TKL-2026-010/1': 17_472_00,
    });
  });

  it('are still rejected when something in them is wrong', () => {
    const [first, ...others] = workspaceFile.quotes;
    const broken = { ...workspaceFile, quotes: [{ ...first, title: 5 }, ...others] };
    expect(parseBackup(JSON.stringify(broken))).toMatchObject({
      ok: false,
      error: { code: 'invalid', issues: [{ quote: first?.number, field: 'title' }] },
    });
    expect(parseBackup(JSON.stringify({ ...workspaceFile, quotes: [null] })).ok).toBe(false);
    const withoutBrand = { ...first, brand: null };
    expect(parseBackup(JSON.stringify({ ...workspaceFile, quotes: [withoutBrand] })).ok).toBe(
      false,
    );
  });
});
