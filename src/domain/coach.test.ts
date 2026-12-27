import { describe, expect, it } from 'vitest';
import { coachQuote, coachRules, partOfTip, type CoachRule, type CostFacts } from './coach';
import { defaultRateInputs } from './hourly-rate';
import { DEFAULT_PROFILE } from './profile';
import type { LineItem, PaymentStage, Quote } from './quote';
import { applyTemplate, TEMPLATE_IDS } from './templates';
import { buildItem, buildMilestone, buildQuote, buildSection } from './testing/builders';

const TODAY = '2026-03-10';
const costs: CostFacts = { redLineBps: 2_000, hourlyRate: null, workdayMilli: 8_000 };
const stage = (due: PaymentStage['due'], shareBps = 5_000): PaymentStage => ({
  ...{ id: `stage-${JSON.stringify(due)}`, label: '', shareBps, due },
});
const onAcceptance = stage({ kind: 'acceptance' });

/** Nothing to say about this one. */
const good = buildQuote({
  issueDate: TODAY,
  validUntil: '2026-04-09',
  sections: [buildSection([buildItem({ description: 'Üç sayfa', unitCost: 50_00 })])],
  terms: 'İki revizyon turu dahildir.',
  schedule: {
    ...{ startDate: '2026-04-20', skipWeekends: true },
    milestones: [
      buildMilestone({ id: 'first', durationDays: 5 }),
      buildMilestone({ id: 'last', startOffsetDays: 5, durationDays: 5 }),
    ],
  },
  paymentStages: [onAcceptance, stage({ kind: 'milestone', milestoneId: 'last' })],
});
const withItems = (...items: LineItem[]) => ({ sections: [buildSection(items)] });
const tipsOf = (
  patch: Partial<Quote>,
  facts: CostFacts | null = costs,
  mutedRules: string[] = [],
) => coachQuote({ ...good, ...patch }, { today: TODAY, mutedRules, costs: facts });
const rulesOf = (...args: Parameters<typeof tipsOf>) => tipsOf(...args).map(({ rule }) => rule);

describe('coachQuote', () => {
  it('has nothing to say about a good quote, or before there is a price', () => {
    expect(tipsOf({})).toEqual([]);
    expect(
      coachQuote(buildQuote({ sections: [] }), { today: TODAY, mutedRules: [], costs }),
    ).toEqual([]);
    expect(tipsOf({ ...withItems(buildItem({ unitPrice: 0 })), terms: '' })).toEqual([]);
  });

  it.each<[CoachRule, Partial<Quote>]>([
    ['no-payment-plan', { paymentStages: [] }],
    [
      'payment-date-passed',
      { paymentStages: [onAcceptance, stage({ kind: 'date', date: '2026-03-09' })] },
    ],
    ['no-revision-limit', { terms: 'Net 30' }],
    ['no-scope', withItems(buildItem({ title: 'Revizyon', unitCost: 0 }))],
    [
      'no-schedule',
      { schedule: { ...good.schedule, milestones: [] }, paymentStages: [onAcceptance] },
    ],
    ['start-passed', { schedule: { ...good.schedule, startDate: '2026-03-09' } }],
    ['short-validity', { validUntil: '2026-03-16' }],
    ['long-validity', { validUntil: '2026-05-10' }],
  ])('points out: %s', (rule, patch) => {
    // Costs or not: these are about what the client sees.
    expect(rulesOf(patch)).toEqual([rule]);
    expect(rulesOf(patch, null)).toEqual([rule]);
    expect(rulesOf(patch, costs, [rule])).toEqual([]);
  });

  it('keeps to its limits', () => {
    expect(rulesOf({ validUntil: '2026-03-17' })).toEqual([]);
    expect(rulesOf({ validUntil: '2026-05-09' })).toEqual([]);
    expect(rulesOf({ validUntil: TODAY })).toEqual(['short-validity']);
    // That it has expired is a warning before sending.
    expect(rulesOf({ validUntil: '2026-03-09' })).toEqual([]);
    expect(rulesOf({ schedule: { ...good.schedule, startDate: TODAY } })).toEqual([]);
    expect(rulesOf({ schedule: { ...good.schedule, startDate: null } })).toEqual([]);
  });

  it('knows when everything is paid at the end', () => {
    const last = stage({ kind: 'milestone', milestoneId: 'last' });
    const first = stage({ kind: 'milestone', milestoneId: 'first' });
    // The work ends on Friday, 1 May.
    const [end, before] = ['2026-05-01', '2026-04-30'].map((date) => stage({ kind: 'date', date }));
    if (!end || !before) throw new Error('No stage');
    for (const paymentStages of [[last], [last, end], [last, { ...onAcceptance, shareBps: 0 }]]) {
      expect(rulesOf({ paymentStages })).toEqual(['pay-at-end']);
    }
    for (const paymentStages of [
      [last, first],
      [end, before],
      [last, onAcceptance],
    ]) {
      expect(rulesOf({ paymentStages })).toEqual([]);
    }
    // Without a start, nobody knows whether a date is the end.
    expect(
      rulesOf({ paymentStages: [end], schedule: { ...good.schedule, startDate: null } }),
    ).toEqual([]);
  });

  it.each([
    'REVİZYON sınırı: 2',
    'Two rounds of revisions',
    'En çok üç düzeltme',
    'one round of changes'.replace('round', 'rounds'),
  ])('finds a word about revisions in "%s"', (text) => {
    expect(rulesOf({ terms: text })).toEqual([]);
    expect(rulesOf({ terms: '', notes: text })).toEqual([]);
  });

  it('finds next to nothing in the templates of the app', () => {
    for (const id of TEMPLATE_IDS) {
      for (const language of ['tr', 'en'] as const) {
        const blank = buildQuote({ language, issueDate: TODAY, validUntil: '2026-04-09' });
        const quote = applyTemplate(blank, id, DEFAULT_PROFILE.taxRateBps);
        const priced = {
          ...quote,
          sections: quote.sections.map((section) => ({
            ...section,
            items: section.items.map((item) => ({ ...item, unitPrice: 100_00 })),
          })),
        };
        // Advice is seldom revised, so its template does not mention that.
        const expected = id === 'consulting' ? [{ rule: 'no-revision-limit' }] : [];
        expect(coachQuote(priced, { today: TODAY, mutedRules: [], costs })).toEqual(expected);
      }
    }
  });
});

describe('rules about costs', () => {
  const described = { description: 'x' };

  it('names lines without a cost as soon as there is one with a cost', () => {
    const lines = [
      buildItem({ ...described, title: 'A', unitCost: 1 }),
      buildItem({ title: 'B' }),
      buildItem({ title: 'C', inclusion: 'optional' }),
    ];
    expect(tipsOf(withItems(...lines))).toEqual([{ rule: 'missing-cost', itemTitles: ['B'] }]);
    expect(tipsOf(withItems(buildItem(described)))).toEqual([]);
  });

  it('warns below the red line', () => {
    const cheap = withItems(buildItem({ ...described, unitCost: 81_00 }));
    expect(tipsOf(cheap)).toEqual([
      { rule: 'low-margin', marginRatio: 0.19, redLineBps: 2_000, tier: null },
    ]);
    expect(tipsOf(cheap, { ...costs, redLineBps: 1_900 })).toEqual([]);
    expect(rulesOf(withItems(buildItem({ ...described, unitCost: 150_00 })))).toEqual([
      'low-margin',
    ]);
  });

  it('names the package with the lowest margin', () => {
    const tiers = ['s', 'm', 'l'].map((id) => ({ id, name: id.toUpperCase(), description: '' }));
    const quote = {
      packages: { tiers, recommendedId: null, defaultId: 's' },
      ...withItems(
        buildItem({ ...described, unitCost: 50_00 }),
        buildItem({ unitCost: 130_00, packageIds: ['m', 'l'] }),
        buildItem({ unitCost: 60_00, packageIds: ['l'] }),
      ),
    };
    expect(tipsOf(quote)).toEqual([
      { rule: 'low-margin', marginRatio: 0.1, redLineBps: 2_000, tier: { position: 2, name: 'M' } },
    ]);
  });

  it('compares hourly and daily prices with the base rate', () => {
    const hourlyRate = {
      ...defaultRateInputs({ currency: 'TRY' }),
      ...{ monthlyNet: 60_000_00, monthlyCosts: 15_000_00 },
    };
    const facts = { ...costs, hourlyRate };
    const line = (title: string, unit: LineItem['unit'], unitPrice: number) =>
      buildItem({ ...described, title, unit, unitPrice });
    const quote = withItems(
      line('Ucuz saat', 'hour', 978_25),
      line('Tam saat', 'hour', 978_26),
      line('Ucuz gün', 'day', 7_825_00),
      line('Tam gün', 'day', 7_826_08),
      line('Sabit', 'fixed', 1),
      line('Fiyatsız', 'hour', 0),
    );
    expect(tipsOf(quote, facts)).toEqual([
      { rule: 'below-rate', base: 978_26, itemTitles: ['Ucuz saat', 'Ucuz gün'] },
    ]);
    expect(tipsOf({ ...quote, currency: 'EUR' }, facts)).toEqual([]);
    expect(tipsOf(quote, { ...facts, hourlyRate: { ...hourlyRate, daysOffPerYear: 365 } })).toEqual(
      [],
    );
  });

  it('is silent about costs while they are hidden', () => {
    const lines = withItems(
      buildItem({ ...described, unitCost: 500_00 }),
      buildItem({ title: 'Maliyetsiz' }),
    );
    expect(rulesOf(lines)).toEqual(['missing-cost', 'low-margin']);
    expect(rulesOf(lines, null)).toEqual([]);
    expect(coachRules(false)).not.toContain('low-margin');
    expect(coachRules(true)).toEqual(
      expect.arrayContaining(['missing-cost', 'low-margin', 'below-rate']),
    );
  });
});

it('leads to a part of the form for every rule', () => {
  const parts = coachRules(true).map((rule) =>
    partOfTip({ rule } as Parameters<typeof partOfTip>[0]),
  );
  expect(new Set(parts)).toEqual(new Set(['payment', 'texts', 'items', 'schedule', 'general']));
});
