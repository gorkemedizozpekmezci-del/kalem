import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkspaceBackup } from '../../domain/backup';
import { groupFamilies } from '../../domain/lifecycle';
import type { Quote } from '../../domain/quote';
import { EMPTY_PARTY } from '../../domain/profile';
import type { MatchedReply } from '../../domain/reply';
import { toTemplate } from '../../domain/saved-template';
import {
  buildCatalogItem,
  buildItem,
  buildJob,
  buildQuote,
  buildSection,
} from '../../domain/testing/builders';
import {
  applyChanges,
  DEFAULT_SETTINGS,
  EMPTY_WORKSPACE,
  type Workspace,
} from '../../domain/workspace';
import type { WorkspaceRepository } from '../../storage/repository';
import { createWorkspace, type WorkspaceApi } from './store';

const createMemoryRepository = () => {
  let saved: Workspace = EMPTY_WORKSPACE;
  let outdate: () => void = () => undefined;
  let notify: () => void = () => undefined;
  return {
    load: vi.fn<WorkspaceRepository['load']>(() =>
      Promise.resolve({ ...saved, unreadableCount: 0 }),
    ),
    commit: vi.fn<WorkspaceRepository['commit']>((changes) => {
      saved = applyChanges(saved, changes);
      return Promise.resolve();
    }),
    onExternalChange: (listener: () => void) => {
      notify = listener;
      return () => undefined;
    },
    onOutdated: (listener: () => void) => {
      outdate = listener;
      return () => undefined;
    },
    upgradeFromOtherTab: () => {
      outdate();
    },
    close: () => Promise.resolve(),
    saved: () => saved,
    changeFromOtherTab: (next: Workspace) => {
      saved = next;
      notify();
    },
  };
};

let repository: ReturnType<typeof createMemoryRepository>;
let workspace: WorkspaceApi;
const numbers = () => workspace.store.getState().quotes.map((quote) => quote.number);

const createSendable = async () => {
  const quote = await workspace.create('tr');
  return workspace.saveDraft({ ...quote, sections: [buildSection([buildItem()])] });
};

beforeEach(async () => {
  let id = 0;
  repository = createMemoryRepository();
  workspace = createWorkspace({
    repository,
    now: () => new Date(2026, 5, 1, 12),
    newId: () => `id-${++id}`,
  });
  await workspace.load();
});

describe('workspace store', () => {
  it('gives concurrent requests different numbers', async () => {
    await Promise.all([workspace.create('tr'), workspace.create('tr'), workspace.create('tr')]);
    expect(numbers()).toEqual(['TKL-2026-001', 'TKL-2026-002', 'TKL-2026-003']);
    expect(repository.saved().quotes).toEqual(workspace.store.getState().quotes);
  });

  it('starts from a template with the tax rate of the sender profile', async () => {
    const { profile } = workspace.store.getState().settings;
    await workspace.updateSettings({ profile: { ...profile, taxRateBps: 1_000 } });
    const quote = await workspace.create('en', 'web');
    expect(quote).toMatchObject({ language: 'en', title: 'Website development' });
    expect(quote.sections[0]?.items[0]?.taxRateBps).toBe(1_000);
    // It can be edited and saved like any other draft.
    await expect(workspace.saveDraft({ ...quote, title: 'Mine' })).resolves.toBeDefined();
  });

  it('does not reuse the number of a deleted quote', async () => {
    await workspace.create('tr');
    await workspace.remove('TKL-2026-001');
    await workspace.create('tr');
    expect(numbers()).toEqual(['TKL-2026-002']);
  });

  it('shows nothing that could not be saved, and recovers afterwards', async () => {
    repository.commit.mockRejectedValueOnce(new Error('Quota exceeded'));
    await expect(workspace.create('tr')).rejects.toThrow('Quota exceeded');
    expect(numbers()).toEqual([]);
    await workspace.create('tr');
    expect(numbers()).toEqual(['TKL-2026-001']);
  });

  it('applies the reply of a client once, to the quote it is for', async () => {
    const { id, number } = await createSendable();
    await workspace.setStatus(number, 'sent');
    const reply: MatchedReply = {
      quoteId: id,
      decision: 'accept',
      packageId: null,
      optionIds: [],
      isSameChoice: true,
    };
    await expect(workspace.applyReply({ ...reply, quoteId: 'gone' })).rejects.toThrow('any more');
    await expect(workspace.applyReply(reply)).resolves.toMatchObject({ id, status: 'approved' });
    await expect(workspace.applyReply(reply)).rejects.toThrow('no longer be applied');
    const draft = await workspace.applyReply({ ...reply, decision: 'change' });
    expect(draft).toMatchObject({ number, revision: 2, status: 'draft' });
    expect(repository.saved().quotes).toHaveLength(2);
  });

  it('opens a revision with what was agreed, but only of the quote it was about', async () => {
    const { id, number } = await createSendable();
    const discount = { kind: 'percent', rateBps: 1_000 } as const;
    const agree = (quote: Quote) => ({ ...quote, discount });
    await expect(workspace.reviseWith(id, agree)).rejects.toThrow('draft');
    const sent = await workspace.setStatus(number, 'sent');
    const revision = await workspace.reviseWith(id, agree);
    expect(revision).toMatchObject({ number, revision: 2, status: 'draft', discount });
    expect(repository.saved().quotes).toContainEqual(sent);
    await expect(workspace.reviseWith(id, agree)).rejects.toThrow('changed');
    await expect(workspace.reviseWith('gone', agree)).rejects.toThrow('changed');
  });

  it('deletes what was noted about a job together with the quote', async () => {
    const quotes = [buildQuote({ number: 'A' }), buildQuote({ number: 'B' })];
    const jobs = [buildJob({ id: 'A' }), buildJob({ id: 'B' })];
    repository.changeFromOtherTab({ ...EMPTY_WORKSPACE, quotes, jobs });
    await workspace.load();
    await workspace.remove('A');
    expect(repository.saved().jobs).toEqual([buildJob({ id: 'B' })]);
    expect(workspace.store.getState().jobs).toEqual(repository.saved().jobs);
  });

  it('notes payments, changes their date and takes them back', async () => {
    const { number } = await createSendable();
    await expect(workspace.markPaid(number, 'whole')).rejects.toThrow('nothing left to pay');
    await workspace.setStatus(number, 'sent');
    await workspace.setStatus(number, 'approved');
    // Two quick clicks note one payment.
    const clicks = [workspace.markPaid(number, 'whole'), workspace.markPaid(number, 'whole')];
    const results = await Promise.allSettled(clicks);
    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    const [payment] = repository.saved().jobs[0]?.payments ?? [];
    if (!payment) throw new Error('Not noted');
    expect(payment).toMatchObject({ stageId: null, paidOn: '2026-06-01' });

    await workspace.changePaymentDate(number, payment.id, '2026-05-20');
    expect(repository.saved().jobs[0]?.payments).toEqual([{ ...payment, paidOn: '2026-05-20' }]);
    await workspace.removePayment(number, payment.id);
    expect(repository.saved().jobs).toEqual([]);
    await workspace.restorePayment(number, payment);
    expect(repository.saved().jobs).toMatchObject([{ id: number, payments: [payment] }]);
    // The decision and the payments are apart: a misclick on the status loses nothing.
    await workspace.setStatus(number, 'sent');
    expect(repository.saved().jobs).toHaveLength(1);
    await expect(workspace.removePayment('missing', payment.id)).rejects.toThrow('Nothing is');
  });

  it('notes what the work took and forgets a job with nothing in it', async () => {
    const { number } = await createSendable();
    const saved = () => repository.saved().jobs;
    const time = { quantityMilli: 2_000, unit: 'hour' as const };
    const entry = { id: 'u', label: '', time, cost: null };
    // As fast as they are typed, one after the other.
    await Promise.all([
      workspace.setActual(number, 'line', { time }),
      workspace.setActual(number, 'line', { extraCost: { amount: 5, currency: 'TRY' } }),
      workspace.putUnplanned(number, entry),
      workspace.setCompleted(number, '2026-06-01'),
    ]);
    expect(saved()).toMatchObject([
      {
        id: number,
        actuals: [{ itemId: 'line', time, extraCost: { amount: 5, currency: 'TRY' } }],
        unplanned: [entry],
        completedOn: '2026-06-01',
      },
    ]);
    await workspace.removeUnplanned(number, 'u');
    await workspace.setCompleted(number, null);
    await workspace.setActual(number, 'line', { time: null, extraCost: null });
    expect(saved()).toEqual([]);
    await expect(workspace.setActual('missing', 'line', { time })).rejects.toThrow('not exist');
  });

  it('walks a quote through sending, revising and discarding the revision', async () => {
    const { number } = await createSendable();
    await workspace.setStatus(number, 'sent');
    const revision = await workspace.revise(number);
    expect(revision).toMatchObject({ number, revision: 2, status: 'draft' });

    const [family] = groupFamilies(workspace.store.getState().quotes);
    expect(family?.previous.map((quote) => quote.status)).toEqual(['sent']);

    await workspace.discardRevision(number);
    expect(workspace.store.getState().quotes.map((quote) => quote.status)).toEqual(['sent']);
    await expect(workspace.discardRevision(number)).rejects.toThrow('Only a draft revision');
  });

  it('does not overwrite a quote that was sent in the meantime', async () => {
    const draft = await createSendable();
    await workspace.setStatus(draft.number, 'sent');
    await expect(workspace.saveDraft({ ...draft, title: 'Late' })).rejects.toThrow('no longer');
    expect(repository.saved().quotes[0]?.title).toBe('');
  });

  it('copies the profile into new quotes only', async () => {
    const before = await workspace.create('tr');
    const profile = { ...DEFAULT_SETTINGS.profile, currency: 'USD', terms: 'New' } as const;
    await workspace.updateSettings({ profile });
    expect(await workspace.create('tr')).toMatchObject({ currency: 'USD', terms: 'New' });
    expect(workspace.store.getState().quotes).toContainEqual(before);
  });

  it('deletes a quote together with its revisions', async () => {
    const { number } = await createSendable();
    await workspace.setStatus(number, 'sent');
    await workspace.revise(number);
    await workspace.remove(number);
    expect(repository.saved().quotes).toEqual([]);
  });

  it('duplicates under a new number and refuses unknown quotes', async () => {
    const { id } = await workspace.create('tr');
    expect(await workspace.duplicate(id)).toMatchObject({ number: 'TKL-2026-002', revision: 1 });
    await expect(workspace.duplicate('missing')).rejects.toThrow('does not exist');
    await expect(workspace.remove('missing')).rejects.toThrow('does not exist');
  });

  it('uses a changed prefix for the next number', async () => {
    await workspace.updateSettings({ numberPrefix: 'ABC' });
    expect(await workspace.create('tr')).toMatchObject({ number: 'ABC-2026-001' });
  });

  it('imports a backup in a single commit', async () => {
    await workspace.create('tr');
    repository.commit.mockClear();
    const backup = createWorkspaceBackup(
      {
        ...repository.saved(),
        quotes: [buildQuote({ number: 'TKL-2026-001' }), buildQuote({ number: 'TKL-2026-005' })],
      },
      '2026-06-01T10:00:00.000Z',
    );

    const summary = await workspace.importBackup(backup, new Map([['TKL-2026-001', 'copy']]));

    expect(summary).toMatchObject({ added: 1, copied: 1 });
    expect(numbers().toSorted()).toEqual(['TKL-2026-001', 'TKL-2026-005', 'TKL-2026-006']);
    expect(repository.commit).toHaveBeenCalledTimes(1);
  });

  it('follows changes from other tabs', async () => {
    workspace.followExternalChanges();
    repository.changeFromOtherTab({ ...repository.saved(), quotes: [buildQuote({ number: 'X' })] });
    await vi.waitFor(() => {
      expect(numbers()).toEqual(['X']);
    });
  });

  it('adds, changes and removes clients and catalog items', async () => {
    const client = await workspace.saveClient({ ...EMPTY_PARTY, company: 'Acme' });
    await workspace.saveClient({ ...client.party, phone: '1' }, client.id);
    const { id, updatedAt, ...values } = buildCatalogItem();
    const item = await workspace.saveCatalogItem(values);
    expect(repository.saved()).toMatchObject({
      clients: [{ id: client.id, party: { company: 'Acme', phone: '1' } }],
      catalog: [{ ...values, id: item.id }],
    });
    expect([item.id, item.updatedAt]).not.toEqual([id, updatedAt]);

    await workspace.removeClient(client.id);
    await workspace.removeCatalogItem(item.id);
    expect(repository.saved()).toEqual(EMPTY_WORKSPACE);
  });

  it('keeps the links of a client that is edited, removed and brought back', async () => {
    const { id, party } = await workspace.saveClient({ ...EMPTY_PARTY, company: 'Acme' });
    const linked = { linkedNumbers: ['A', 'B'], excludedNumbers: ['C'] };
    const [saved] = repository.saved().clients;
    if (!saved) throw new Error('No client');
    repository.changeFromOtherTab({ ...repository.saved(), clients: [{ ...saved, ...linked }] });
    await workspace.load();

    const edited = await workspace.saveClient({ ...party, phone: '1' }, id);
    expect(edited).toMatchObject({ party: { phone: '1' }, ...linked });

    await workspace.removeClient(id);
    const other = { ...saved, id: 'other', linkedNumbers: ['B'] };
    repository.changeFromOtherTab({ ...repository.saved(), clients: [other] });
    await workspace.load();
    await workspace.restoreClient(edited);
    // One quote never belongs to two clients.
    expect(repository.saved().clients).toEqual([other, { ...edited, linkedNumbers: ['A'] }]);
  });

  it('notes backups, and that the reminder was dismissed', async () => {
    const at = new Date(2026, 5, 1, 12).toISOString();
    await workspace.dismissBackupReminder();
    expect(repository.saved().backupReminder).toEqual({ lastBackupAt: null, dismissedAt: at });
    await workspace.noteBackup('2026-05-01T10:00:00.000Z');
    await workspace.dismissBackupReminder();
    expect(workspace.store.getState().backupReminder).toEqual({
      lastBackupAt: '2026-05-01T10:00:00.000Z',
      dismissedAt: at,
    });
    expect(repository.saved().settings).toEqual(DEFAULT_SETTINGS);
  });

  it('saves templates and starts quotes from them with the current profile', async () => {
    const source = await workspace.create('en');
    const values = toTemplate(
      { ...source, title: 'Shop', sections: [buildSection([buildItem()])] },
      { name: 'Shop', keepPrices: true },
    );
    const { id } = await workspace.saveTemplate(values);
    await workspace.saveTemplate({ ...values, name: 'Renamed' }, id);
    expect(repository.saved().templates).toMatchObject([{ id, name: 'Renamed' }]);

    await workspace.updateSettings({
      profile: { ...DEFAULT_SETTINGS.profile, sender: { ...EMPTY_PARTY, company: 'Studio' } },
    });
    const quote = await workspace.createFromSaved(id);
    expect(quote).toMatchObject({ title: 'Shop', language: 'en', sender: { company: 'Studio' } });
    expect(quote.number).not.toBe(source.number);

    await workspace.removeTemplate(id);
    expect(workspace.store.getState().templates).toEqual([]);
    await expect(workspace.createFromSaved(id)).rejects.toThrow('does not exist');
    expect(workspace.store.getState().quotes).toContainEqual(quote);
  });

  it('stores no catalog item that could not be read again', async () => {
    const invalid = buildCatalogItem({ unitPrice: 10_000_000_000, quantityMilli: 100_000_000 });
    await expect(workspace.saveCatalogItem(invalid)).rejects.toThrow();
    expect(repository.commit).not.toHaveBeenCalled();
  });

  it('says so while an older tab holds up the database, and when this tab is the old one', async () => {
    let open: () => void = () => undefined;
    repository.load.mockImplementationOnce(
      (onBlocked) =>
        new Promise((resolve) => {
          onBlocked?.();
          open = () => {
            resolve({ ...EMPTY_WORKSPACE, unreadableCount: 0 });
          };
        }),
    );
    const loading = workspace.load();
    await vi.waitFor(() => {
      expect(workspace.store.getState().phase).toBe('blocked');
    });
    open();
    await loading;
    expect(workspace.store.getState().phase).toBe('ready');

    const stop = workspace.followExternalChanges();
    repository.upgradeFromOtherTab();
    expect(workspace.store.getState()).toMatchObject({ phase: 'ready', isOutdated: true });
    stop();
  });

  it('refuses to write while the workspace could not be loaded', async () => {
    repository.load.mockRejectedValueOnce(new Error('Blocked'));
    await expect(workspace.load()).rejects.toThrow('Blocked');
    expect(workspace.store.getState().phase).toBe('failed');
    await expect(workspace.create('tr')).rejects.toThrow('not loaded');
    expect(repository.commit).not.toHaveBeenCalled();
  });

  it('adds samples and clears them again, without touching own quotes', async () => {
    const own = await workspace.create('tr');
    await workspace.addSamples('tr');
    expect(workspace.store.getState().quotes.length).toBeGreaterThan(4);
    await workspace.removeSamples(new Set());
    expect(workspace.store.getState()).toMatchObject({ quotes: [own], clients: [], catalog: [] });
  });

  it('starts a quote for a saved client and links its number in the same step', async () => {
    const party = { ...EMPTY_PARTY, company: 'Mavi', taxNumber: '1234567890' };
    const { id } = await workspace.saveClient(party);
    repository.commit.mockClear();

    const quote = await workspace.create('en', 'web', id);
    expect(quote).toMatchObject({ client: party, language: 'en', status: 'draft' });
    expect(quote.sections.length).toBeGreaterThan(0);
    expect(repository.commit).toHaveBeenCalledTimes(1);
    expect(repository.commit.mock.calls[0]?.[0]).toMatchObject({
      put: [{ number: quote.number }],
      clients: { put: [{ id, linkedNumbers: [quote.number] }] },
    });

    const values = toTemplate(quote, { name: 'Shop', keepPrices: true });
    const template = await workspace.saveTemplate(values);
    const second = await workspace.createFromSaved(template.id, id);
    expect(second.client).toEqual(party);
    expect(repository.saved().clients).toMatchObject([
      { linkedNumbers: [quote.number, second.number] },
    ]);
  });

  it('starts no quote for a client that is gone, and none half when saving fails', async () => {
    const before = repository.saved();
    await expect(workspace.create('en', null, 'gone')).rejects.toThrow('does not exist');
    expect(repository.saved()).toBe(before);

    const { id } = await workspace.saveClient({ ...EMPTY_PARTY, company: 'Mavi' });
    repository.commit.mockRejectedValueOnce(new Error('Storage is full'));
    await expect(workspace.create('en', null, id)).rejects.toThrow('full');
    expect(workspace.store.getState()).toMatchObject({
      quotes: [],
      counters: {},
      clients: [{ id, linkedNumbers: [] }],
    });
  });

  it('moves a quote between clients, and back again', async () => {
    const { number } = await workspace.create('tr');
    const a = await workspace.saveClient({ ...EMPTY_PARTY, company: 'A' });
    const b = await workspace.saveClient({ ...EMPTY_PARTY, company: 'B' });
    const links = () =>
      Object.fromEntries(
        repository
          .saved()
          .clients.map(({ party, linkedNumbers, excludedNumbers }) => [
            party.company,
            [linkedNumbers, excludedNumbers],
          ]),
      );
    await workspace.linkQuote(a.id, number);
    const before = await workspace.linkQuote(b.id, number);
    expect(links()).toEqual({ A: [[], []], B: [[number], []] });
    await workspace.setLinks(number, before);
    expect(links()).toEqual({ A: [[number], []], B: [[], []] });
    await workspace.excludeQuote(a.id, number);
    expect(links()).toEqual({ A: [[], [number]], B: [[], []] });

    await workspace.linkQuote(a.id, number);
    await expect(workspace.linkQuote('gone', number)).rejects.toThrow('does not exist');
    await expect(workspace.excludeQuote(a.id, 'TKL-1999-001')).rejects.toThrow('does not exist');
    expect(links()).toEqual({ A: [[number], []], B: [[], []] });
  });
});
