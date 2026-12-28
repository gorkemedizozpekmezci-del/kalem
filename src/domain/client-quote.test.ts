import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toClientQuote } from './client-quote';
import { computePricing } from './pricing';
import { fingerprintOf } from './reply-code';
import { quoteArbitrary } from './testing/arbitraries';
import {
  buildAccount,
  buildItem,
  buildMilestone,
  buildQuote,
  buildSection,
} from './testing/builders';

/** Every object key that occurs anywhere in `value`. */
function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      if (!Array.isArray(value)) keys.add(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}

describe('toClientQuote confidentiality', () => {
  it('never contains a cost, whatever the line state', () => {
    const secretCost = 987_654_321;
    const inclusions = ['included', 'optional', 'optional-selected'] as const;
    const quote = buildQuote({
      sections: [
        buildSection(inclusions.map((inclusion) => buildItem({ inclusion, unitCost: secretCost }))),
      ],
    });
    expect(JSON.stringify(quote)).toContain(String(secretCost));
    expect(JSON.stringify(toClientQuote(quote))).not.toContain(String(secretCost));
  });

  it('does not pass through fields it does not know', () => {
    const item = { ...buildItem(), futureInternalField: 'secret' };
    const quote = { ...buildQuote({ sections: [buildSection([item])] }), internalMemo: 'secret' };
    expect(JSON.stringify(toClientQuote(quote))).not.toContain('secret');
  });

  it('has no cost, profit or margin key for any quote', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, (quote) => {
        const keys = [...collectKeys(toClientQuote(quote))];
        expect(keys.filter((key) => /cost|profit|margin|revenue/i.test(key))).toEqual([]);
      }),
    );
  });

  it('is identical whether or not costs were entered', async () => {
    await fc.assert(
      fc.property(quoteArbitrary, (quote) => {
        const withoutCosts = {
          ...quote,
          sections: quote.sections.map((section) => ({
            ...section,
            items: section.items.map((item) => ({ ...item, unitCost: null })),
          })),
        };
        expect(toClientQuote(quote)).toEqual(toClientQuote(withoutCosts));
      }),
    );
  });
});

describe('toClientQuote content', () => {
  it('lists unselected optional lines separately and drops sections left empty', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          buildItem({ title: 'Design' }),
          buildItem({ title: 'Logo', inclusion: 'optional' }),
        ]),
        buildSection([buildItem({ title: 'SEO', inclusion: 'optional' })], { title: 'Extras' }),
      ],
    });

    const client = toClientQuote(quote);

    expect(client.sections.map((s) => s.lines.map((line) => line.title))).toEqual([['Design']]);
    expect(client.optionalLines.map((line) => [line.sectionTitle, line.title])).toEqual([
      ['Section', 'Logo'],
      ['Extras', 'SEO'],
    ]);
  });

  it('carries discounts, withholding and the computed totals', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          buildItem({ discount: { kind: 'percent', rateBps: 500 } }),
          buildItem({ discount: { kind: 'amount', amount: 1_00 } }),
        ]),
      ],
      discount: { kind: 'percent', rateBps: 1_000 },
      withholding: { enabled: true, rateBps: 2_000 },
    });

    const client = toClientQuote(quote);
    const pricing = computePricing(quote);

    expect(client.sections[0]?.lines).toMatchObject([
      { discountRateBps: 500, discount: 5_00, net: 95_00 },
      { discountRateBps: null, discount: 1_00, net: 99_00 },
    ]);
    expect(client.totals).toMatchObject({
      discountRateBps: 1_000,
      discount: pricing.quoteDiscount,
      withholding: { rateBps: 2_000, amount: pricing.withholding },
      payable: pricing.payable,
    });
    expect(toClientQuote(buildQuote()).totals.withholding).toBeNull();
  });

  it('resolves payment stages and the timeline', () => {
    const quote = buildQuote({
      sections: [buildSection([buildItem({ unitPrice: 1_000_00 })])],
      schedule: {
        startDate: '2026-01-05',
        skipWeekends: true,
        milestones: [
          buildMilestone({
            id: 'm1',
            title: 'Launch',
            durationDays: 6,
            deliverables: ['Site', ' ', '', 'Manual'],
          }),
        ],
      },
      paymentStages: [
        { id: 'p1', label: 'Start', shareBps: 4_000, due: { kind: 'acceptance' } },
        { id: 'p2', label: 'Mid', shareBps: 3_000, due: { kind: 'date', date: '2026-02-01' } },
        { id: 'p3', label: 'End', shareBps: 3_000, due: { kind: 'milestone', milestoneId: 'm1' } },
      ],
    });

    const client = toClientQuote(quote);

    expect(client.paymentStages.map(({ amount, due }) => ({ amount, due }))).toEqual([
      { amount: 400_00, due: { kind: 'acceptance' } },
      { amount: 300_00, due: { kind: 'date', date: '2026-02-01' } },
      { amount: 300_00, due: { kind: 'milestone', milestoneTitle: 'Launch' } },
    ]);
    expect(client.timeline.milestones[0]).toMatchObject({
      title: 'Launch',
      deliverables: ['Site', 'Manual'],
      startDate: '2026-01-05',
      endDate: '2026-01-12',
    });
  });

  it('marks drafts, and only drafts', () => {
    const statuses = ['draft', 'sent', 'approved', 'rejected'] as const;
    const marked = statuses.filter((status) => toClientQuote(buildQuote({ status })).isDraft);
    expect(marked).toEqual(['draft']);
  });

  it('leaves the milestone title blank when the milestone no longer exists', () => {
    const quote = buildQuote({
      paymentStages: [
        { id: 'p', label: '', shareBps: 10_000, due: { kind: 'milestone', milestoneId: 'gone' } },
      ],
    });
    expect(toClientQuote(quote).paymentStages[0]?.due).toEqual({
      kind: 'milestone',
      milestoneTitle: '',
    });
  });
});

it('shows a bank account only if the author wants it there', () => {
  const sections = [buildSection([buildItem()])];
  expect(toClientQuote(buildQuote({ sections })).bank).toBeNull();
  const bank = { ...buildAccount(), note: 'secret' };
  expect(toClientQuote(buildQuote({ sections, bank })).bank).toEqual(buildAccount());
  expect(
    toClientQuote(buildQuote({ sections, bank: buildAccount({ iban: ' ' }) })).bank,
  ).toBeNull();
});

describe('the signature of the sender', () => {
  const signatureDataUrl = 'data:image/png;base64,AAAA';
  const signed = buildQuote({ status: 'sent', signatureDataUrl });

  it('is there only together with the block it belongs to', () => {
    expect(toClientQuote(signed).signatureDataUrl).toBe(signatureDataUrl);
    expect(toClientQuote({ ...signed, showSignatureBlock: false }).signatureDataUrl).toBeNull();
  });

  it('does not change what a reply is about', async () => {
    const unsigned = { ...signed, signatureDataUrl: null };
    expect(await fingerprintOf(toClientQuote(signed))).toBe(
      await fingerprintOf(toClientQuote(unsigned)),
    );
  });
});
