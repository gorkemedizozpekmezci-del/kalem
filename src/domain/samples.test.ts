import { describe, expect, it } from 'vitest';
import { createWorkspaceBackup, resolveImport } from './backup';
import { jobSchema } from './job';
import { groupFamilies, isExpired } from './lifecycle';
import { librarySchemas } from './library';
import { dueFollowUps } from './follow-up';
import { computeMargin } from './margin';
import { nextQuoteNumber } from './numbering';
import { computeReceivables } from './payments';
import { computePricing } from './pricing';
import { overlapsOf, projectCalendar } from './project-calendar';
import { quoteSchema, type Quote } from './quote';
import { addSamples, createSamples, hasNoOwnData, removeSamples, reportSamples } from './samples';
import { computeCalibration, computeScorecard } from './scorecard';
import { checkBeforeSending } from './send-check';
import { computeOverview } from './statistics';
import { buildCatalogItem, buildJob, buildQuote } from './testing/builders';
import {
  applyChanges,
  DEFAULT_SETTINGS,
  EMPTY_WORKSPACE,
  withoutOrphans,
  type Workspace,
} from './workspace';

const NOW = new Date('2026-12-25T10:00:00.000Z');
const TODAY = '2026-12-25';
const LATER = '2026-12-26T08:00:00.000Z';
const NONE = new Set<string>();

const fill = (workspace: Workspace = EMPTY_WORKSPACE, language: 'tr' | 'en' = 'tr') =>
  applyChanges(workspace, addSamples(workspace, language, NOW));
const clear = (workspace: Workspace, alsoIds: ReadonlySet<string> = NONE) =>
  applyChanges(workspace, withoutOrphans(workspace, removeSamples(workspace, alsoIds)));
const change = (workspace: Workspace, id: string, patch: Partial<Quote>): Workspace => ({
  ...workspace,
  quotes: workspace.quotes.map((quote) =>
    quote.id === id ? { ...quote, ...patch, updatedAt: LATER } : quote,
  ),
});

describe.each(['tr', 'en'] as const)('samples in %s', (language) => {
  const samples = createSamples(language, NOW);

  it('are valid records with unique ids', () => {
    for (const quote of samples.quotes) expect(quoteSchema.parse(quote)).toEqual(quote);
    for (const client of samples.clients) librarySchemas.clients.parse(client);
    for (const item of samples.catalog) librarySchemas.catalog.parse(item);
    for (const job of samples.jobs) expect(jobSchema.parse(job)).toEqual(job);
    const ids = [...samples.quotes, ...samples.clients, ...samples.catalog].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(samples.quotes.every((quote) => quote.language === language)).toBe(true);
  });

  it('show what Kalem can do', () => {
    const { quotes } = samples;
    expect(new Set(quotes.map(({ brand }) => brand.design)).size).toBe(3);
    expect(quotes.some(({ revision }) => revision === 2)).toBe(true);
    const lines = quotes.flatMap(({ sections }) => sections.flatMap(({ items }) => items));
    expect(lines.some(({ inclusion }) => inclusion === 'optional')).toBe(true);
    const overview = computeOverview(quotes, { period: null, today: TODAY });
    expect(overview.counts).toEqual({ draft: 1, pending: 1, expired: 0, approved: 2, rejected: 1 });
    expect(dueFollowUps(quotes, TODAY)).toHaveLength(1);
    expect(quotes.filter(({ packages }) => packages !== null)).toHaveLength(1);
    // The pending project shares weeks with an approved one.
    const { projects } = projectCalendar(quotes, TODAY);
    const pending = projects.find(({ kind }) => kind === 'pending');
    expect(pending && overlapsOf(pending, projects, TODAY)).toHaveLength(1);
  });

  it('show payments and a finished job that took longer than planned', () => {
    const { quotes, jobs } = samples;
    const [totals, ...others] = computeReceivables(quotes, jobs, null).currencies;
    expect(others).toEqual([]);
    expect(totals).toMatchObject({ count: 2, overpaid: 0 });
    expect(totals?.received).toBeGreaterThan(0);
    expect(totals?.remaining).toBeGreaterThan(0);

    const { jobs: counted } = computeCalibration(quotes, jobs, 8_000);
    expect(counted.map(({ bps }) => bps)).toEqual([1_711]);
    const family = groupFamilies(quotes).find(({ number }) => number === counted[0]?.number);
    const job = jobs.find(({ id }) => id === family?.number);
    const card = family && computeScorecard(family, job, 8_000);
    expect(card).toMatchObject({
      basis: 'complete',
      itemIdsMissingTime: [],
      hasForeignCosts: false,
    });
    expect(card?.actual.profit).toBeGreaterThan(0);
    expect(card?.actual.profit).toBeLessThan(card?.estimate.profit ?? 0);
  });

  it('are priced, profitable and ready to send', () => {
    for (const quote of samples.quotes) {
      const margin = computeMargin(quote, computePricing(quote));
      expect(margin.itemIdsMissingCost).toEqual([]);
      expect(margin.profit).toBeGreaterThan(0);
    }
    const draft = samples.quotes.find(({ status }) => status === 'draft');
    expect(draft && checkBeforeSending(draft, TODAY)).toEqual({ blockers: [], warnings: [] });
    expect(samples.quotes.filter((quote) => isExpired(quote, TODAY))).toEqual([]);
  });
});

describe('adding samples', () => {
  it('leaves settings, numbers and counters alone', () => {
    const filled = fill();
    expect(filled.settings).toBe(EMPTY_WORKSPACE.settings);
    expect(filled.counters).toBe(EMPTY_WORKSPACE.counters);
    const next = nextQuoteNumber({
      prefix: DEFAULT_SETTINGS.numberPrefix,
      year: 2026,
      counters: filled.counters,
      numbersInUse: filled.quotes.map(({ number }) => number),
    });
    expect(next.number).toBe('TKL-2026-001');
  });

  it('does not overwrite a sample that the author has kept', () => {
    const kept = clear(change(fill(), 'sample-quote-4-r1', { title: 'Mine' }));
    expect(kept.quotes.map(({ title }) => title)).toEqual(['Mine']);
    const again = fill(kept, 'en');
    expect(again.quotes).toHaveLength(6);
    expect(again.quotes.find(({ id }) => id === 'sample-quote-4-r1')?.title).toBe('Mine');
  });
});

it('never notes a payment for a sample that the author has worked with', () => {
  // As version 3 added them: without any job.
  const old = { ...fill(), jobs: [] };
  expect(fill(old).jobs).toEqual([]);
  const { jobs } = fill();
  expect(jobs).toHaveLength(2);
  expect(fill({ ...EMPTY_WORKSPACE, jobs }).jobs).toEqual(jobs);
});

it('samples never count among the finished work of the author', () => {
  const { quotes, jobs } = fill();
  const own = quotes.map((quote) => ({
    ...quote,
    id: `own-${quote.id}`,
    number: `A-${quote.number}`,
  }));
  const ownJobs = jobs.map((job) => ({ ...job, id: `A-${job.id}` }));
  const both = computeCalibration([...quotes, ...own], [...jobs, ...ownJobs], 8_000);
  expect(both.jobs.map(({ number }) => number)).toEqual(['A-ORNEK-2026-002']);
});

describe('clearing samples', () => {
  const own = buildQuote({ id: 'own', number: 'TKL-2026-001' });
  const ownItem = buildCatalogItem({ id: 'own-item' });

  it('removes untouched samples and nothing else', () => {
    const before = { ...EMPTY_WORKSPACE, quotes: [own], catalog: [ownItem] };
    expect(clear(fill(before))).toEqual(before);
    expect(clear(fill())).toEqual(EMPTY_WORKSPACE);
    expect(clear(before)).toEqual(before);
  });

  it('keeps an edited quote unless it is chosen', () => {
    const edited = change(fill(), 'sample-quote-4-r1', { title: 'Mine' });
    expect(reportSamples(edited).changed).toEqual([
      {
        kind: 'quotes',
        id: 'sample-quote-4-r1',
        ids: ['sample-quote-4-r1'],
        number: 'ORNEK-2026-004',
        name: 'Mine',
      },
    ]);
    expect(clear(edited).quotes.map(({ id }) => id)).toEqual(['sample-quote-4-r1']);
    expect(clear(edited, new Set(['sample-quote-4-r1'])).quotes).toEqual([]);
  });

  it('keeps all revisions of a sample that the author has revised', () => {
    const filled = fill();
    const approved = filled.quotes.find(({ id }) => id === 'sample-quote-2-r2');
    if (!approved) throw new Error('The sample is missing');
    const third: Quote = { ...approved, id: 'third', revision: 3, status: 'draft' };
    const revised = { ...filled, quotes: [...filled.quotes, third] };
    expect(
      clear(revised)
        .quotes.map(({ revision }) => revision)
        .sort(),
    ).toEqual([1, 2, 3]);
    expect(clear(revised, new Set(['third'])).quotes).toEqual([]);
  });

  it('keeps changed library entries', () => {
    const filled = fill();
    const changed: Workspace = {
      ...filled,
      clients: filled.clients.map((client, index) =>
        index === 0 ? { ...client, party: { ...client.party, phone: '1' } } : client,
      ),
      catalog: filled.catalog.map((item, index) =>
        index === 0 ? { ...item, unitPrice: 1 } : item,
      ),
    };
    const cleared = clear(changed);
    expect(cleared.clients).toEqual([changed.clients[0]]);
    expect(cleared.catalog).toEqual([changed.catalog[0]]);
    const ids = reportSamples(changed).changed.map(({ id }) => id);
    expect(clear(changed, new Set(ids))).toEqual(EMPTY_WORKSPACE);
  });

  it('never removes a record of the author, whatever is asked for', () => {
    const workspace = fill({ ...EMPTY_WORKSPACE, quotes: [own], catalog: [ownItem] });
    const cleared = clear(workspace, new Set(['own', 'own-item']));
    expect(cleared.quotes).toEqual([own]);
    expect(cleared.catalog).toEqual([ownItem]);
  });
});

describe('a backup next to samples', () => {
  const settings = { ...DEFAULT_SETTINGS, numberPrefix: 'ABC' };
  const backup = createWorkspaceBackup({ ...EMPTY_WORKSPACE, settings }, LATER);
  const settingsAfter = (workspace: Workspace) =>
    resolveImport(workspace, backup, new Map(), { newId: () => 'new', year: 2026 }).changes
      .settings;

  it('restores its settings while there is nothing of the author yet', () => {
    expect(hasNoOwnData(EMPTY_WORKSPACE)).toBe(true);
    expect(hasNoOwnData(fill())).toBe(true);
    expect(settingsAfter(fill())).toEqual(settings);
  });

  it('keeps the settings as soon as there is', () => {
    const edited = change(fill(), 'sample-quote-4-r1', { title: 'Mine' });
    const withOwn = fill({ ...EMPTY_WORKSPACE, quotes: [buildQuote({ id: 'own' })] });
    for (const workspace of [edited, withOwn]) {
      expect(hasNoOwnData(workspace)).toBe(false);
      expect(settingsAfter(workspace)).toEqual(DEFAULT_SETTINGS);
    }
  });
});

it('a sample with a payment holds work of the author, and takes it along when it goes', () => {
  const samples = fill();
  const approved = samples.quotes.find(({ status }) => status === 'approved');
  if (!approved) throw new Error('No approved sample');
  const others = samples.jobs.filter(({ id }) => id !== approved.number);
  const workspace = { ...samples, jobs: [...others, buildJob({ id: approved.number })] };
  expect(reportSamples(workspace).changed.map(({ id }) => id)).toEqual([approved.id]);
  expect(hasNoOwnData(workspace)).toBe(false);
  expect(clear(workspace).quotes.map(({ number }) => number)).toContain(approved.number);
  const changes = withoutOrphans(workspace, removeSamples(workspace, new Set([approved.id])));
  expect(applyChanges(workspace, changes)).toMatchObject({ quotes: [], jobs: [] });
});

it('a sample job that nobody has changed is cleared like the other samples', () => {
  const workspace = fill();
  expect(workspace.jobs).toHaveLength(2);
  expect(reportSamples(workspace).changed).toEqual([]);
  expect(hasNoOwnData(workspace)).toBe(true);
  const changes = withoutOrphans(workspace, removeSamples(workspace, NONE));
  expect(applyChanges(workspace, changes)).toMatchObject({ quotes: [], jobs: [] });
});
