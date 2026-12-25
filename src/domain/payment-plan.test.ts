import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sum } from './money';
import { computePaymentPlan } from './payment-plan';
import { balancedSharesArbitrary } from './testing/arbitraries';

const stagesOf = (shares: number[]) =>
  shares.map((shareBps, index) => ({ id: `stage-${index}`, shareBps }));
const amountsOf = (shares: number[], payable: number) =>
  computePaymentPlan(stagesOf(shares), payable).stages.map((stage) => stage.amount);

describe('computePaymentPlan', () => {
  it('splits a 40/30/30 plan', () => {
    expect(amountsOf([4_000, 3_000, 3_000], 71_460_00)).toEqual([28_584_00, 21_438_00, 21_438_00]);
  });

  it('does not lose the rounding difference', () => {
    // Rounding each stage on its own would give 33.34 + 33.33 + 33.34 = 100.01.
    expect(amountsOf([3_334, 3_333, 3_333], 100_01)).toEqual([33_35, 33_33, 33_33]);
  });

  it('reports how much of an unfinished plan is unassigned', () => {
    const plan = computePaymentPlan(stagesOf([5_000, 2_000]), 1_000_00);
    expect(plan.unassignedBps).toBe(3_000);
    expect(plan.stages.map((stage) => stage.amount)).toEqual([500_00, 200_00]);
  });

  it('reports overassigned plans as a negative remainder', () => {
    expect(computePaymentPlan(stagesOf([8_000, 5_000]), 100).unassignedBps).toBe(-3_000);
  });

  it('treats a missing plan as balanced', () => {
    expect(computePaymentPlan([], 100)).toEqual({ stages: [], unassignedBps: 0 });
  });

  it('adds up to the payable amount for any balanced plan', async () => {
    await fc.assert(
      fc.property(
        balancedSharesArbitrary,
        fc.integer({ min: 0, max: 1_000_000_000_000 }),
        (shares, payable) => {
          expect(sum(amountsOf(shares, payable))).toBe(payable);
        },
      ),
    );
  });
});
