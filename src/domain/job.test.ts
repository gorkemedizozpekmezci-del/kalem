import { describe, expect, it } from 'vitest';
import {
  createQuoteBackup,
  createWorkspaceBackup,
  parseBackup,
  planImport,
  resolveImport,
} from './backup';
import type { Backup, ConflictDecision } from './backup';
import { jobSchema, type Job } from './job';
import { groupFamilies } from './lifecycle';
import type { Quote } from './quote';
import { buildJob, buildQuote } from './testing/builders';
import { applyChanges, EMPTY_WORKSPACE, withoutOrphans, type Workspace } from './workspace';

const NUMBER = 'TKL-2026-001';
const exportedAt = '2026-06-01T10:00:00.000Z';
const payment = {
  id: 'p1',
  stageId: 's1',
  received: { amount: 40_000, currency: 'TRY' as const },
  paidOn: '2026-05-04',
};
const job = buildJob({ payments: [payment] });
const quote = buildQuote({ id: 'a', number: NUMBER });
const workspaceOf = (quotes: Quote[], jobs: Job[]): Workspace => ({
  ...EMPTY_WORKSPACE,
  quotes,
  jobs,
});
const fileOf = (quotes: Quote[], jobs: Job[]) =>
  createWorkspaceBackup(workspaceOf(quotes, jobs), exportedAt);

function run(workspace: Workspace, backup: Backup, decision: ConflictDecision = 'skip') {
  let id = 0;
  const { changes } = resolveImport(workspace, backup, new Map([[NUMBER, decision]]), {
    newId: () => `new-${++id}`,
    year: 2026,
  });
  return applyChanges(workspace, changes);
}

describe('jobSchema', () => {
  const time = { quantityMilli: 1_500, unit: 'day' as const };
  const cost = { amount: 5, currency: 'EUR' as const };

  it('accepts what can be noted about a job', () => {
    const full = buildJob({
      payments: [payment, { ...payment, id: 'p2', stageId: null }],
      actuals: [
        { itemId: 'i1', time, extraCost: null },
        { itemId: 'i2', time: null, extraCost: cost },
      ],
      unplanned: [{ id: 'u1', label: 'Taşıma', time: null, cost }],
      completedOn: '2026-06-01',
    });
    expect(jobSchema.parse(JSON.parse(JSON.stringify(full)))).toEqual(full);
  });

  it.each<[string, Partial<Job>]>([
    [
      'a negative payment',
      { payments: [{ ...payment, received: { amount: -1, currency: 'TRY' } }] },
    ],
    ['an impossible day', { payments: [{ ...payment, paidOn: '2026-02-30' }] }],
    ['the same payment twice', { payments: [payment, payment] }],
    [
      'two entries for one line',
      {
        actuals: [
          { itemId: 'i', time, extraCost: null },
          { itemId: 'i', time: null, extraCost: cost },
        ],
      },
    ],
  ])('rejects %s', (_, overrides) => {
    expect(jobSchema.safeParse(buildJob(overrides)).success).toBe(false);
  });
});

describe('a job in a backup', () => {
  it('comes back with its quote', () => {
    const parsed = parseBackup(JSON.stringify(fileOf([quote], [job])));
    if (!parsed.ok) throw new Error('Not readable');
    expect(run(EMPTY_WORKSPACE, parsed.backup).jobs).toEqual([job]);
  });

  it('is in the file of a single quote, without those of others', () => {
    const [family] = groupFamilies([quote]);
    if (!family) throw new Error('No family');
    const file = createQuoteBackup(family, [job, buildJob({ id: 'OTHER' })], exportedAt);
    expect(file.jobs).toEqual([job]);
    expect(parseBackup(JSON.stringify(file)).ok).toBe(true);
  });

  it('is rejected when it is there twice', () => {
    expect(parseBackup(JSON.stringify(fileOf([quote], [job, job]))).ok).toBe(false);
  });

  it('makes a difference: a quote with other payments is not the same', () => {
    const other = buildJob({ payments: [{ ...payment, paidOn: '2026-05-05' }] });
    const plan = (local: Job[], incoming: Job[]) =>
      planImport({ quotes: [quote], jobs: local }, { quotes: [quote], jobs: incoming });
    expect(plan([job], [job]).unchanged).toHaveLength(1);
    expect(plan([job], [other]).conflicts).toHaveLength(1);
    expect(plan([], [job]).conflicts).toHaveLength(1);
    // An older file knows nothing about payments, which is not a contradiction.
    expect(plan([job], []).unchanged).toHaveLength(1);
  });

  it('follows the decision about its quote', () => {
    const incoming = buildJob({ payments: [], completedOn: '2026-06-01' });
    const local = workspaceOf([quote], [job]);
    const file = fileOf([{ ...quote, title: 'Changed' }], [incoming]);
    expect(run(local, file, 'skip').jobs).toEqual([job]);
    expect(run(local, file, 'replace').jobs).toEqual([incoming]);
    expect(run(local, file, 'copy').jobs).toEqual([job, { ...incoming, id: 'TKL-2026-002' }]);
  });

  it('is not lost when its quote is replaced from a file without one', () => {
    const file = fileOf([{ ...quote, title: 'Changed' }], []);
    const result = run(workspaceOf([quote], [job]), file, 'replace');
    expect(result.quotes[0]?.title).toBe('Changed');
    expect(result.jobs).toEqual([job]);
  });

  it('is left out without a quote', () => {
    expect(run(EMPTY_WORKSPACE, fileOf([quote], [job, buildJob({ id: 'X' })])).jobs).toEqual([job]);
  });
});

it('payments do not move to an unrelated quote with the same number', () => {
  const other = buildQuote({ id: 'z', number: NUMBER });
  const result = run(workspaceOf([quote], [job]), fileOf([other], []), 'replace');
  expect(result.quotes).toEqual([other]);
  expect(result.jobs).toEqual([]);
  const incoming = buildJob({ completedOn: '2026-06-01' });
  const withJob = fileOf([other], [incoming]);
  expect(run(workspaceOf([quote], [job]), withJob, 'replace').jobs).toEqual([incoming]);
});

describe('withoutOrphans', () => {
  const revision = buildQuote({ id: 'b', number: NUMBER, revision: 2 });
  const workspace = workspaceOf([quote, revision], [job]);

  it('deletes the job with the last revision of its quote', () => {
    expect(withoutOrphans(workspace, { deleteIds: ['b'] })).toEqual({ deleteIds: ['b'] });
    expect(withoutOrphans(workspace, { deleteIds: ['a', 'b'] })).toEqual({
      deleteIds: ['a', 'b'],
      jobs: { deleteIds: [NUMBER], put: [] },
    });
  });

  it('keeps the job of a quote that is stored but could not be read', () => {
    const unreadable = workspaceOf([quote], [buildJob({ id: 'UNREADABLE' })]);
    expect(withoutOrphans(unreadable, { deleteIds: ['a'] })).toEqual({ deleteIds: ['a'] });
  });

  it('does not add a job without a quote', () => {
    const changes = { jobs: { put: [buildJob({ id: 'X' }), job] } };
    expect(withoutOrphans(workspace, changes)).toEqual({ jobs: { deleteIds: [], put: [job] } });
  });
});
