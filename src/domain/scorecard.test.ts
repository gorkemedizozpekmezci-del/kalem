import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { putUnplanned, removeUnplanned, setActual, setCompleted } from './actuals';
import { isJobEmpty, jobSchema, type Job } from './job';
import type { QuoteFamily } from './lifecycle';
import { computeMargin } from './margin';
import { toPaymentSummary } from './payment-summary';
import { computePricing } from './pricing';
import type { LineItem, Quote } from './quote';
import { computeCalibration, computeScorecard, deviationBps, type Scorecard } from './scorecard';
import { packagedQuoteArbitrary, quoteArbitrary } from './testing/arbitraries';
import { buildItem, buildJob, buildQuote, buildSection } from './testing/builders';

const NOW = '2026-06-01T10:00:00.000Z';
const DAY = 8_000;
const NUMBER = 'TKL-2026-001';

const hour = (quantityMilli: number) => ({ quantityMilli, unit: 'hour' as const });
const day = (quantityMilli: number) => ({ quantityMilli, unit: 'day' as const });
const lira = (amount: number) => ({ amount, currency: 'TRY' as const });
const actual = (
  itemId: string,
  time: Job['actuals'][number]['time'],
  cost: number | null = null,
) => ({
  ...{ itemId, time },
  extraCost: cost === null ? null : lira(cost),
});

/** 10 hours at 100 (cost 40), 2 days at 800 (cost 320), and a fixed 500 (cost 100). */
const design = buildItem({ id: 'design', quantityMilli: 10_000, unitCost: 40_00 });
const build = buildItem({
  ...{ id: 'build', unit: 'day', quantityMilli: 2_000, unitPrice: 800_00, unitCost: 320_00 },
});
const license = buildItem({ id: 'license', unit: 'fixed', unitPrice: 500_00, unitCost: 100_00 });
const quoteOf = (items: LineItem[], more: Partial<Quote> = {}) =>
  buildQuote({ status: 'approved', sections: [buildSection(items)], ...more });
const familyOf = (current: Quote, previous: Quote[] = []): QuoteFamily => ({
  ...{ number: current.number, current, previous },
});
const approved = quoteOf([design, build, license]);

function score(
  job: Partial<Job>,
  quote = approved,
  workday = DAY,
  previous: Quote[] = [],
): Scorecard {
  const card = computeScorecard(familyOf(quote, previous), buildJob(job), workday);
  if (!card) throw new Error('Nothing agreed');
  return card;
}

const complete = [
  actual('design', hour(15_000)),
  actual('build', day(2_500)),
  actual('license', hour(1_000), 50_00),
];

describe('computeScorecard', () => {
  it('compares time, cost and profit with the estimate', () => {
    const card = score({
      actuals: complete,
      unplanned: [{ id: 'u', label: 'Taşıma', time: hour(4_000), cost: lira(60_00) }],
    });
    expect(card.estimate).toMatchObject({ revenue: 3_100_00, cost: 1_140_00, profit: 1_960_00 });
    // 15 x 40 + 2.5 x 320 + 100, and expenses of 50 and 60.
    expect(card.actual).toMatchObject({ revenue: 3_100_00, cost: 1_610_00, profit: 1_490_00 });
    // 10 h + 2 days against 15 h + 2.5 days. The fixed price has no estimated time.
    expect(card.time).toEqual({ estimated: 26_000, actual: 35_000, bps: 3_462 });
    expect(card.unplannedMilli).toBe(4_000);
    expect(card.spentMilli).toBe(40_000);
    expect(card.perHour).toEqual({ revenue: 77_50, profit: 37_25 });
    expect(card).toMatchObject({ hasActuals: true, basis: 'complete', hasForeignCosts: false });
  });

  it('counts a day as the author says', () => {
    const card = score({ actuals: complete }, approved, 7_500);
    expect(card.time).toMatchObject({ estimated: 25_000, actual: 33_750 });
    // The cost is per day, however long that is.
    expect(card.actual.cost).toBe(1_550_00);
  });

  it('converts a time that was noted in another unit than the line has by now', () => {
    const card = score({ actuals: [actual('design', day(1_000)), actual('build', hour(4_000))] });
    expect(card.lines.map(({ spentMilli }) => spentMilli)).toEqual([8_000, 4_000, null]);
    expect(card.actual.cost).toBe(8 * 40_00 + 160_00 + 100_00);
  });

  it('names lines without a time instead of giving amounts per hour', () => {
    const card = score({ actuals: [actual('design', hour(12_000))] });
    expect(card.itemIdsMissingTime).toEqual(['build', 'license']);
    expect(card.perHour).toBeNull();
    expect(card.time).toEqual({ estimated: 10_000, actual: 12_000, bps: 2_000 });
    // The estimate stands in for the rest.
    expect(card.actual.cost).toBe(480_00 + 640_00 + 100_00);
    expect(card.basis).toBe('missing-time');
  });

  it('does not divide by zero hours', () => {
    const card = score({
      actuals: ['design', 'build', 'license'].map((id) => actual(id, hour(0))),
    });
    expect(card).toMatchObject({ spentMilli: 0, perHour: null, itemIdsMissingTime: [] });
    expect(card.actual.cost).toBe(100_00);
    const nothing = score(
      { actuals: [actual('i', hour(0))] },
      quoteOf([buildItem({ id: 'i', quantityMilli: 0 })]),
    );
    expect(nothing.time).toEqual({ estimated: 0, actual: 0, bps: null });
    expect(nothing.basis).toBe('no-time-lines');
  });

  it('has nothing to compare before something was noted', () => {
    for (const card of [
      score({}),
      score({ completedOn: '2026-06-01' }),
      score({ unplanned: [{ id: 'u', label: 'x', time: null, cost: null }] }),
    ]) {
      expect(card).toMatchObject({ hasActuals: false, time: null });
      expect(card.actual).toEqual(card.estimate);
    }
    expect(computeScorecard(familyOf(buildQuote({ status: 'sent' })), null, DAY)).toBeNull();
    expect(computeScorecard(familyOf(approved), null, DAY)?.hasActuals).toBe(false);
  });

  it('keeps expenses in another currency out and says so', () => {
    const extraCost = { amount: 70_00, currency: 'EUR' as const };
    const card = score({ actuals: [{ itemId: 'design', time: null, extraCost }] });
    expect(card.hasForeignCosts).toBe(true);
    expect(card.actual).toEqual(card.estimate);
  });

  it('counts work for a line that is no longer agreed, without a revenue for it', () => {
    const revised = quoteOf([build], { revision: 2 });
    const card = score({ actuals: complete }, revised, DAY, [approved]);
    expect(card.lines.map(({ itemId, isAgreed }) => [itemId, isAgreed])).toEqual([
      ['build', true],
      ['design', false],
      ['license', false],
    ]);
    expect(card.lines[1]).toMatchObject({ title: 'Item', estimatedMilli: null });
    expect(card.estimate).toMatchObject({ revenue: 1_600_00, cost: 640_00 });
    // Its fixed cost was never due, only what was spent.
    expect(card.actual.cost).toBe(800_00 + 600_00 + 50_00);
    expect(card.time).toEqual({ estimated: 16_000, actual: 20_000, bps: 2_500 });
    expect(card.spentMilli).toBe(36_000);
    // A line nobody knows any more.
    expect(score({ actuals: [actual('gone', hour(1_000))] }).lines[3]).toMatchObject({ title: '' });
  });

  it('does not add the cost of a removed line in another currency', () => {
    const revised = quoteOf([build], { revision: 2, currency: 'USD' });
    const time = [actual('build', day(2_000)), actual('design', hour(15_000))];
    const card = score({ actuals: time }, revised, DAY, [approved]);
    expect(card.hasForeignCosts).toBe(true);
    // The hours were spent whatever the currency.
    expect(card).toMatchObject({ spentMilli: 31_000, currency: 'USD' });
    expect(card.actual.cost).toBe(640_00);
    // Nothing was left out where the line has no cost per hour.
    for (const removed of [
      { ...design, unitCost: null },
      { ...license, id: 'design' },
    ]) {
      const before = quoteOf([removed, build]);
      expect(score({ actuals: time }, revised, DAY, [before]).hasForeignCosts).toBe(false);
    }
  });

  it('is based on the accepted package and the options in it', () => {
    const packages = {
      tiers: ['s', 'l'].map((id) => ({ id, name: id, description: '' })),
      ...{ recommendedId: null, defaultId: 's' },
    };
    const items = [design, { ...build, packageIds: ['l'] }];
    const small = quoteOf(items, { packages, acceptedPackageId: 's' });
    expect(score({}, small).lines.map(({ itemId }) => itemId)).toEqual(['design']);
    expect(score({}, { ...small, acceptedPackageId: 'l' }).lines).toHaveLength(2);
    const option = { ...license, inclusion: 'optional' as const };
    expect(score({}, quoteOf([design, option])).lines).toHaveLength(1);
  });

  it('points out lines without a cost', () => {
    const free = quoteOf([{ ...design, unitCost: null }]);
    const card = score({ actuals: [actual('design', hour(20_000), 5_00)] }, free);
    expect(card.itemIdsMissingCost).toEqual(['design']);
    expect(card.actual.cost).toBe(5_00);
  });

  it('stays within safe integers however much time was mistyped', () => {
    const item = buildItem({ id: 'i', unitPrice: 0, quantityMilli: 0, unitCost: 10_000_000_000 });
    const card = score({ actuals: [actual('i', day(100_000_000))] }, quoteOf([item]), 24_000);
    expect(Number.isSafeInteger(card.actual.cost)).toBe(true);
    expect(card.actual.profit).toBeLessThan(0);
  });

  it('returns the estimate when everything took as long as planned', async () => {
    await fc.assert(
      fc.property(fc.oneof(quoteArbitrary, packagedQuoteArbitrary), (some) => {
        const quote: Quote = { ...some, status: 'approved' };
        const items = quote.sections.flatMap((section) => section.items);
        const { lines } = computePricing(quote);
        const actuals = lines.flatMap(({ itemId }) => {
          const item = items.find(({ id }) => id === itemId);
          if (!item) return [];
          const time =
            item.unit === 'fixed'
              ? hour(0)
              : { quantityMilli: item.quantityMilli, unit: item.unit };
          return [{ itemId, time, extraCost: null }];
        });
        const card = score({ id: quote.number, actuals }, quote);
        expect(card.actual).toEqual(card.estimate);
        const { revenue, cost } = computeMargin(quote, computePricing(quote));
        expect(card.estimate).toMatchObject({ revenue, cost });
        expect(card.time?.actual).toBe(card.time?.estimated);
        expect(card.itemIdsMissingTime).toEqual([]);
        if (card.perHour) {
          expect(Number.isFinite(card.perHour.revenue + card.perHour.profit)).toBe(true);
        } else expect(card.spentMilli).toBe(0);
      }),
    );
  });
});

it('gives no deviation from nothing or from a loss', () => {
  expect(Object.is(deviationBps(100_000, 99_999), 0)).toBe(true);
  expect([deviationBps(0, 5), deviationBps(-5, 5), deviationBps(100, 75)]).toEqual([
    null,
    null,
    -2_500,
  ]);
});

/** One completed job whose ten hours took this many. */
function jobsWith(hours: (number | null)[], completed = true) {
  const pairs = hours.map((spent, index) => {
    const number = `TKL-2026-${String(index + 1).padStart(3, '0')}`;
    const quote = quoteOf([design], { id: `q${index}`, number, title: `İş ${index + 1}` });
    const job = buildJob({
      id: number,
      actuals: spent === null ? [] : [actual('design', hour(spent * 1_000))],
      completedOn: completed ? `2026-05-${String(index + 1).padStart(2, '0')}` : null,
    });
    return { quote, job };
  });
  return [pairs.map(({ quote }) => quote), pairs.map(({ job }) => job), DAY] as const;
}

describe('computeCalibration', () => {
  it('waits for five completed jobs', () => {
    const four = computeCalibration(...jobsWith([20, 20, 20, 20]));
    expect(four).toMatchObject({ medianBps: null, isNotable: false });
    expect(four.jobs).toHaveLength(4);
    expect(computeCalibration(...jobsWith([20, 20, 20, 20, 20]))).toMatchObject({
      ...{ medianBps: 10_000, isNotable: true },
    });
    expect(computeCalibration(...jobsWith([20, 20, 20, 20, 20], false)).jobs).toEqual([]);
  });

  it('only counts jobs with a time for every line priced by time', () => {
    expect(computeCalibration(...jobsWith([20, 20, null, 20, 20])).jobs).toHaveLength(4);
    const [quotes, jobs] = jobsWith([20]);
    expect(computeCalibration([], jobs, DAY).jobs).toEqual([]);
    const sent = quotes.map((quote): Quote => ({ ...quote, status: 'sent' }));
    expect(computeCalibration(sent, jobs, DAY).jobs).toEqual([]);
  });

  it('takes the median, so that one disaster does not decide', () => {
    expect(computeCalibration(...jobsWith([10, 11, 12, 13, 90])).medianBps).toBe(2_000);
    expect(computeCalibration(...jobsWith([10, 11, 12, 13, 14, 90])).medianBps).toBe(2_500);
  });

  it.each([
    [10.9, 900, false],
    [11, 1_000, true],
    [9, -1_000, true],
    [9.1, -900, false],
  ])('mentions deviations from ten percent on: %d hours', (hours, medianBps, isNotable) => {
    const found = computeCalibration(...jobsWith(Array.from({ length: 5 }, () => hours)));
    expect(found).toMatchObject({ medianBps, isNotable });
  });

  it('looks at the ten jobs completed last, newest first', () => {
    const { jobs, medianBps } = computeCalibration(
      ...jobsWith([90, 90, 90, ...Array<number>(10).fill(12)]),
    );
    expect(jobs).toHaveLength(10);
    expect(jobs[0]).toEqual({
      ...{ number: 'TKL-2026-013', title: 'İş 13', completedOn: '2026-05-13', bps: 2_000 },
    });
    expect(medianBps).toBe(2_000);
  });
});

describe('noting what the work took', () => {
  it('changes one value of a line and drops empty entries', () => {
    const first = setActual(NUMBER, null, 'design', { time: hour(0) }, NOW);
    expect(first).toEqual(buildJob({ actuals: [actual('design', hour(0))], updatedAt: NOW }));
    const second = setActual(NUMBER, first, 'design', { extraCost: lira(5) }, NOW);
    expect(second.actuals).toEqual([actual('design', hour(0), 5)]);
    const more = setActual(NUMBER, second, 'build', { time: day(1_000) }, NOW);
    expect(more.actuals).toHaveLength(2);
    expect(jobSchema.safeParse(more).success).toBe(true);
    const cleared = setActual(NUMBER, second, 'design', { time: null, extraCost: null }, NOW);
    expect(isJobEmpty(cleared)).toBe(true);
  });

  it('adds, replaces and removes unplanned work in place', () => {
    const entry = (id: string, label = '') => ({ id, label, time: null, cost: null });
    let job = putUnplanned(NUMBER, null, entry('a'), NOW);
    job = putUnplanned(NUMBER, job, entry('b'), NOW);
    job = putUnplanned(NUMBER, job, entry('a', 'Taşıma'), NOW);
    expect(job.unplanned).toEqual([entry('a', 'Taşıma'), entry('b')]);
    expect(removeUnplanned(job, 'a', NOW).unplanned).toEqual([entry('b')]);
  });

  it('keeps payments when the job is completed or goes on', () => {
    const payment = { ...{ id: 'p', stageId: null, paidOn: '2026-05-01' }, received: lira(5) };
    const job = setCompleted(NUMBER, buildJob({ payments: [payment] }), '2026-06-01', NOW);
    expect(job).toMatchObject({ payments: [payment], completedOn: '2026-06-01' });
    expect(setCompleted(NUMBER, job, null, NOW).completedOn).toBeNull();
    expect(isJobEmpty(setCompleted(NUMBER, null, null, NOW))).toBe(true);
  });
});

it('leaves nothing of the scorecard in the payment summary for the client', () => {
  const internal = buildJob({
    actuals: complete,
    unplanned: [{ id: 'u', label: 'GİZLİ', time: hour(4_321), cost: lira(777_31) }],
    completedOn: '2026-06-02',
  });
  const summary = (job: Job) => toPaymentSummary(approved, job, null, '2026-06-01');
  expect(summary(internal)).toEqual(summary(buildJob()));
});
