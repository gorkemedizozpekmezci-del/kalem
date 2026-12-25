import { allocate, mulDivRound, sum, zip } from './money';
import type { PaymentStage } from './quote';
import { FULL_RATE_BPS } from './units';

export interface PaymentPlan {
  stages: { stageId: string; shareBps: number; amount: number }[];
  /** 100% minus the sum of shares. Non-zero while the author is still editing the plan. */
  unassignedBps: number;
}

/** Once the shares add up to 100%, the stage amounts add up to `payable` exactly. */
export function computePaymentPlan(
  stages: readonly Pick<PaymentStage, 'id' | 'shareBps'>[],
  payable: number,
): PaymentPlan {
  if (stages.length === 0) return { stages: [], unassignedBps: 0 };

  const shares = stages.map((stage) => stage.shareBps);
  const unassignedBps = FULL_RATE_BPS - sum(shares);
  const amounts =
    unassignedBps === 0
      ? allocate(payable, shares)
      : shares.map((share) => mulDivRound(payable, share, FULL_RATE_BPS));

  return {
    stages: zip(stages, amounts).map(([stage, amount]) => ({
      stageId: stage.id,
      shareBps: stage.shareBps,
      amount,
    })),
    unassignedBps,
  };
}
