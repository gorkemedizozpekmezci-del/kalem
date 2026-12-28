import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createWorkspaceBackup, parseBackup, resolveImport, type ConflictDecision } from './backup';
import { excludeNumber, linkNumber, withoutNumbers } from './client-links';
import type { SavedClient } from './library';
import type { Quote } from './quote';
import { buildClient, buildQuote } from './testing/builders';
import { applyChanges, EMPTY_WORKSPACE, withoutOrphans, type Workspace } from './workspace';

const [N1, N2, N3] = ['TKL-2026-001', 'TKL-2026-002', 'TKL-2026-003'] as const;
const client = (id: string, linkedNumbers: string[] = [], excludedNumbers: string[] = []) =>
  buildClient({ company: `Company ${id}` }, { id, linkedNumbers, excludedNumbers });
const quote = (number: string, id = `${number}-id`) => buildQuote({ id, number });
const workspaceOf = (quotes: Quote[], clients: SavedClient[]): Workspace => ({
  ...EMPTY_WORKSPACE,
  quotes,
  clients,
});
const linksOf = (clients: readonly SavedClient[]) =>
  Object.fromEntries(
    clients.map(({ id, linkedNumbers, excludedNumbers }) => [id, [linkedNumbers, excludedNumbers]]),
  );

describe('links between clients and quotes', () => {
  it('move to the client that was chosen last', () => {
    const clients = [client('a', [N1, N2]), client('b', [], [N1])];
    expect(linksOf(linkNumber(clients, 'b', N1))).toEqual({ a: [[N2], []], b: [[N1], []] });
    expect(linksOf(excludeNumber(clients, 'a', N1))).toEqual({
      a: [[N2], [N1]],
      b: [[], [N1]],
    });
  });

  it('change nothing that is as it should be', () => {
    const clients = [client('a', [N1]), client('b', [], [N1])];
    const same = [
      linkNumber(clients, 'a', N1),
      excludeNumber(clients, 'b', N1),
      withoutNumbers(clients, new Set([N2])),
    ];
    for (const result of same)
      expect(result.map((entry, index) => entry === clients[index])).toEqual([true, true]);
  });
});

describe('deleting a quote', () => {
  const workspace = workspaceOf(
    [quote(N1), quote(N2)],
    [client('a', [N1, N2]), client('b', [], [N1])],
  );
  const after = (changes: Parameters<typeof withoutOrphans>[1], from = workspace) =>
    linksOf(applyChanges(from, withoutOrphans(from, changes)).clients);

  it('forgets its links, so that another quote with the number does not get them', () => {
    expect(after({ deleteIds: [`${N1}-id`] })).toEqual({ a: [[N2], []], b: [[], []] });
  });

  it('keeps those of clients that are saved with the same change', () => {
    const renamed = { ...client('a', [N1, N2]), party: { ...client('a').party, company: 'New' } };
    expect(after({ deleteIds: [`${N1}-id`], clients: { put: [renamed] } })).toMatchObject({
      a: [[N2], []],
    });
  });

  it('keeps links to a quote that is stored but could not be read', () => {
    const unreadable = workspaceOf([quote(N1)], [client('a', [N1, N3])]);
    expect(after({ deleteIds: [`${N1}-id`] }, unreadable)).toEqual({ a: [[N3], []] });
  });
});

describe('links in backups', () => {
  const run = (
    here: Workspace,
    there: Workspace,
    decisions: Record<string, ConflictDecision> = {},
    replaceLibrary = false,
  ) => {
    const file = parseBackup(
      JSON.stringify(createWorkspaceBackup(there, '2026-06-01T10:00:00.000Z')),
    );
    if (!file.ok) throw new Error(JSON.stringify(file.error));
    let id = 0;
    const { changes, summary } = resolveImport(
      here,
      file.backup,
      new Map(Object.entries(decisions)),
      { newId: () => `copy-${++id}`, year: 2026, replaceLibrary },
    );
    const result = applyChanges(here, changes);
    return { result, summary, links: linksOf(result.clients) };
  };
  const there = workspaceOf([quote(N1), quote(N2)], [client('a', [N1], [N2]), client('b', [N2])]);

  it('come back with everything else', () => {
    const { result, summary } = run(EMPTY_WORKSPACE, there);
    expect(result.clients).toEqual(there.clients);
    expect(summary.linked).toBe(0);
    expect(run(result, there)).toMatchObject({
      result,
      summary: { linked: 0, library: { added: 0, kept: 0, replaced: 0 } },
    });
  });

  it('are added to clients that are here already, by id or by content', () => {
    const here = workspaceOf(there.quotes, [
      client('a'),
      { ...client('b'), id: 'saved here on its own' },
    ]);
    const { links, summary } = run(here, there);
    expect(links).toEqual({ a: [[N1], [N2]], 'saved here on its own': [[N2], []] });
    expect(summary).toMatchObject({ linked: 2, library: { added: 0, kept: 0 } });
  });

  it('are added to a client that was edited here, without undoing the edit', () => {
    const edited = { ...client('a'), party: { ...client('a').party, phone: '1' } };
    const { result, links } = run(workspaceOf(there.quotes, [edited]), there);
    expect(links.a).toEqual([[N1], [N2]]);
    expect(result.clients.find(({ id }) => id === 'a')?.party.phone).toBe('1');
  });

  it('do not overrule what was decided here, unless the entries of the file are wanted', () => {
    const here = workspaceOf(there.quotes, [
      { ...client('a', [N2]), party: { ...client('a').party, phone: '1' } },
      client('b', [], [N2]),
      client('c', [N1]),
    ]);
    expect(run(here, there).links).toEqual({ a: [[N2], []], b: [[], [N2]], c: [[N1], []] });
    const replaced = run(here, there, {}, true);
    expect(replaced.links).toEqual({ a: [[N1], [N2]], b: [[N2], []], c: [[], []] });
    expect(replaced.result.clients.find(({ id }) => id === 'a')?.party.phone).toBe('');
  });

  it('keep links of a replaced entry that the file says nothing about', () => {
    const here = workspaceOf(
      [...there.quotes, quote(N3)],
      [{ ...client('a', [N3]), party: { ...client('a').party, phone: '1' } }],
    );
    expect(run(here, there, {}, true).links.a).toEqual([[N3, N1], [N2]]);
  });

  describe('when another quote here has the same number', () => {
    const here = workspaceOf([quote(N1, 'unrelated')], [client('c', [N1])]);

    it('do not get attached to it', () => {
      expect(run(here, there).links).toEqual({ a: [[], [N2]], b: [[N2], []], c: [[N1], []] });
    });
    it('follow the copy to its new number', () => {
      const { result, links } = run(here, there, { [N1]: 'copy' });
      expect(result.quotes.find(({ number }) => number === N3)?.id).toBe('copy-1');
      expect(links).toEqual({ a: [[N3], [N2]], b: [[N2], []], c: [[N1], []] });
    });
    it('take over the number when they replace it', () => {
      const { links, summary } = run(here, there, { [N1]: 'replace' });
      // The client that lost its quote did not get anything.
      expect(summary.linked).toBe(0);
      expect(links).toEqual({
        ...{ a: [[N1], [N2]], b: [[N2], []], c: [[], []] },
      });
    });
  });

  it('survive when a newer revision here is kept', () => {
    const revised = { ...quote(N1), title: 'Edited here' };
    expect(run(workspaceOf([revised], []), there).links.a).toEqual([[N1], [N2]]);
  });

  it('are left out when the file does not have their quote', () => {
    const dangling = workspaceOf([quote(N1)], [client('a', [N1, 'GONE-1'], ['GONE-2'])]);
    expect(run(EMPTY_WORKSPACE, dangling).links).toEqual({ a: [[N1], []] });
  });

  it('never leave a quote with two clients, whatever is in the file', async () => {
    const numbers = fc.subarray([N1, N2, N3]);
    const clients = fc
      .array(fc.tuple(fc.constantFrom('a', 'b', 'c', 'd'), numbers, numbers), { maxLength: 4 })
      .map((entries) => [
        ...new Map(entries.map((entry) => [entry[0], client(...entry)])).values(),
      ]);
    // Here the rule holds already.
    const local = clients.map((entries) =>
      entries.map((entry, index) => ({
        ...entry,
        linkedNumbers: entry.linkedNumbers.filter(
          (number) =>
            !entries.slice(0, index).some((other) => other.linkedNumbers.includes(number)),
        ),
        excludedNumbers: entry.excludedNumbers.filter(
          (number) => !entry.linkedNumbers.includes(number),
        ),
      })),
    );
    const decision = fc.constantFrom<ConflictDecision>('skip', 'copy', 'replace');
    const quotes = (device: string) =>
      fc
        .array(fc.tuple(fc.constantFrom(N1, N2, N3), fc.constantFrom('same', device)), {
          maxLength: 3,
        })
        .map((entries) =>
          [...new Map(entries).entries()].map(([number, id]) => quote(number, `${id}-${number}`)),
        );
    await fc.assert(
      fc.property(
        ...[quotes('here'), local, quotes('there'), clients, decision, fc.boolean()],
        (hereQuotes, hereClients, thereQuotes, thereClients, choice, replaces) => {
          const { result } = run(
            workspaceOf(hereQuotes, hereClients),
            workspaceOf(thereQuotes, thereClients),
            { [N1]: choice, [N2]: choice, [N3]: choice },
            replaces,
          );
          const linked = result.clients.flatMap(({ linkedNumbers }) => linkedNumbers);
          expect(new Set(linked).size).toBe(linked.length);
          for (const { linkedNumbers, excludedNumbers } of result.clients) {
            expect(excludedNumbers.filter((number) => linkedNumbers.includes(number))).toEqual([]);
            expect(new Set(excludedNumbers).size).toBe(excludedNumbers.length);
          }
        },
      ),
    );
  });
});
