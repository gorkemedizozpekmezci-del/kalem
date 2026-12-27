import { describe, expect, it } from 'vitest';
import { filledOptionalParts } from './optional-parts';
import type { Quote } from './quote';
import { buildQuote } from './testing/builders';

const EMPTY: Partial<Quote> = {
  discount: null,
  withholding: { enabled: false, rateBps: 2_000 },
  schedule: { startDate: null, skipWeekends: true, milestones: [] },
  paymentStages: [],
  notes: '',
  terms: ' \n',
  showSignatureBlock: true,
};
const NONE = { packages: false, discountTax: false, schedule: false, payment: false, texts: false };

describe('filledOptionalParts', () => {
  it('finds nothing in a quote with the bare necessities', () => {
    expect(filledOptionalParts(buildQuote(EMPTY))).toEqual(NONE);
  });

  it.each<[keyof typeof NONE, Partial<Quote>]>([
    ['discountTax', { discount: { kind: 'percent', rateBps: 0 } }],
    ['discountTax', { withholding: { enabled: true, rateBps: 0 } }],
    ['schedule', { schedule: { startDate: '2026-01-05', skipWeekends: true, milestones: [] } }],
    [
      'schedule',
      {
        schedule: {
          startDate: null,
          skipWeekends: true,
          milestones: [
            {
              id: 'm',
              title: '',
              description: '',
              startOffsetDays: 0,
              durationDays: 1,
              deliverables: [],
            },
          ],
        },
      },
    ],
    [
      'payment',
      { paymentStages: [{ id: 's', label: '', shareBps: 0, due: { kind: 'acceptance' } }] },
    ],
    [
      'packages',
      {
        packages: {
          tiers: ['a', 'b'].map((id) => ({ id, name: '', description: '' })),
          recommendedId: null,
          defaultId: 'a',
        },
      },
    ],
    ['texts', { notes: 'Hello' }],
    ['texts', { terms: 'Net 14' }],
  ])('finds %s', (part, patch) => {
    expect(filledOptionalParts(buildQuote({ ...EMPTY, ...patch }))).toEqual({
      ...NONE,
      [part]: true,
    });
  });
});
