import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  computeHourlyRate,
  defaultRateInputs,
  rateInputsSchema,
  type HourlyRate,
  type RateInputs,
  type RateIssue,
} from './hourly-rate';
import { LIMITS } from './quote';

const DAY = 8_000;
const example: RateInputs = {
  ...defaultRateInputs({ currency: 'TRY' }),
  monthlyNet: 60_000_00,
  monthlyCosts: 15_000_00,
};
const rateOf = (patch: Partial<RateInputs> = {}, workday = DAY): HourlyRate => {
  const result = computeHourlyRate({ ...example, ...patch }, workday);
  if ('issues' in result) throw new Error(result.issues.join());
  return result;
};

describe('computeHourlyRate', () => {
  it('follows the formula', () => {
    // 12 x (60,000 / 0.8 + 15,000) = 1,080,000 over 230 days x 8 h x 60% = 1,104 hours.
    expect(rateOf()).toEqual({
      ...{ base: 978_26, sale: 1_222_83, workdays: 230, billableMilli: 1_104_000 },
    });
    expect(rateOf({ marginBps: 0 }).sale).toBe(978_26);
    expect(rateOf({ taxRateBps: 0 }).base).toBe(815_22);
    // Half the hours cost twice as much.
    expect(rateOf({}, 4_000).base).toBe(1_956_52);
  });

  it.each<[RateIssue, Partial<RateInputs>, number?]>([
    ['no-amounts', { monthlyNet: 0, monthlyCosts: 0 }],
    ['tax', { taxRateBps: 10_000 }],
    ['tax', { taxRateBps: 9_001 }],
    ['margin', { marginBps: 10_000 }],
    ['no-billable', { billableRateBps: 0 }],
    ['no-days', { daysOffPerYear: 260 }],
    ['no-days', { daysOffPerYear: 365 }],
    ['no-days', {}, 0],
    ['too-high', { monthlyNet: LIMITS.unitAmount, billableRateBps: 100 }],
  ])('explains instead of dividing: %s', (issue, patch, workday = DAY) => {
    expect(computeHourlyRate({ ...example, ...patch }, workday)).toEqual({ issues: [issue] });
  });

  it('reports everything that is wrong at once', () => {
    const inputs = { ...example, taxRateBps: 10_000, marginBps: 10_000, billableRateBps: 0 };
    expect(computeHourlyRate(inputs, DAY)).toEqual({ issues: ['tax', 'no-billable', 'margin'] });
  });

  it('starts with inputs that can be stored', () => {
    expect(rateInputsSchema.safeParse(defaultRateInputs({ currency: 'EUR' })).success).toBe(true);
  });

  it('gives a finite rate or a reason for everything that can be typed', async () => {
    const rate = fc.integer({ min: 0, max: 10_000 });
    const amount = fc.integer({ min: 0, max: LIMITS.unitAmount });
    await fc.assert(
      fc.property(
        fc.record({
          ...{ currency: fc.constant('TRY' as const), monthlyNet: amount, monthlyCosts: amount },
          ...{ taxRateBps: rate, billableRateBps: rate, marginBps: rate },
          workdaysPerWeek: fc.integer({ min: 1, max: 7 }),
          daysOffPerYear: fc.integer({ min: 0, max: 365 }),
        }),
        fc.integer({ min: 1_000, max: 24_000 }),
        (inputs, workday) => {
          const result = computeHourlyRate(inputs, workday);
          if ('issues' in result) {
            expect(result.issues.length).toBeGreaterThan(0);
            return;
          }
          expect(rateInputsSchema.safeParse(inputs).success).toBe(true);
          expect(Number.isSafeInteger(result.base) && Number.isSafeInteger(result.sale)).toBe(true);
          expect(result.sale).toBeGreaterThanOrEqual(result.base);
          expect(result.sale).toBeLessThanOrEqual(LIMITS.unitAmount);
          // Working all billable hours for the base brings in what is needed.
          const hours =
            ((52 * inputs.workdaysPerWeek - inputs.daysOffPerYear) *
              workday *
              inputs.billableRateBps) /
            1e7;
          const needed =
            12 * (inputs.monthlyNet / (1 - inputs.taxRateBps / 10_000) + inputs.monthlyCosts);
          expect(Math.abs(result.base - needed / hours)).toBeLessThanOrEqual(0.51);
        },
      ),
    );
  });
});
