/**
 * INTERNAL. What an hour of the author has to cost, from what should be left at the end. Results
 * must never reach client-facing output.
 *
 *   base = 12 x (net / (1 - tax) + costs) / hours a year that clients pay for
 *   sale = base / (1 - margin)
 */
import { z } from 'zod';
import type { SenderProfile } from './profile';
import {
  currencySchema,
  FULL_RATE_BPS,
  LIMITS,
  QUANTITY_SCALE,
  rateBpsSchema,
  unitAmountSchema,
} from './quote';

/** Taxes and margins beyond this leave nothing to divide by. */
export const MAX_PARTIAL_RATE_BPS = 9_000;
const partialRateSchema = rateBpsSchema.max(MAX_PARTIAL_RATE_BPS);
const MIN_BILLABLE_BPS = 100;

export const rateInputsSchema = z.object({
  currency: currencySchema,
  /** What should be left for the author, after tax. */
  monthlyNet: unitAmountSchema,
  monthlyCosts: unitAmountSchema,
  taxRateBps: partialRateSchema,
  workdaysPerWeek: z.int().min(1).max(7),
  daysOffPerYear: z.int().min(0).max(365),
  /** The part of the working time that clients pay for. */
  billableRateBps: rateBpsSchema.min(MIN_BILLABLE_BPS),
  marginBps: partialRateSchema,
});
export type RateInputs = z.infer<typeof rateInputsSchema>;

/** Amounts are missing on purpose: nobody else can guess them. */
export const defaultRateInputs = ({ currency }: Pick<SenderProfile, 'currency'>): RateInputs => ({
  currency,
  monthlyNet: 0,
  monthlyCosts: 0,
  taxRateBps: 2_000,
  workdaysPerWeek: 5,
  daysOffPerYear: 30,
  billableRateBps: 6_000,
  marginBps: 2_000,
});

/** Why there is no rate. */
export type RateIssue = 'tax' | 'margin' | 'no-days' | 'no-billable' | 'no-amounts' | 'too-high';

export interface HourlyRate {
  /** Before tax and margin: working for less means missing the target. */
  base: number;
  sale: number;
  /** Working days a year, after days off. */
  workdays: number;
  /** Hours a year that clients pay for, in thousandths. */
  billableMilli: number;
}

const WEEKS_PER_YEAR = 52;
const MONTHS_PER_YEAR = 12;

/** `value / divisor`, rounded half up. Exact, however large the products get. */
const divide = (value: bigint, divisor: bigint) => (value * 2n + divisor) / (divisor * 2n);

/**
 * Takes inputs beyond the schema as well, to be able to say what is wrong with them. All issues are
 * reported at once, and nothing is divided as long as there are any.
 */
export function computeHourlyRate(
  inputs: RateInputs,
  workdayMilli: number,
): HourlyRate | { issues: RateIssue[] } {
  const { monthlyNet, monthlyCosts, taxRateBps, marginBps, billableRateBps } = inputs;
  const workdays = WEEKS_PER_YEAR * inputs.workdaysPerWeek - inputs.daysOffPerYear;
  const issues: RateIssue[] = [];
  if (monthlyNet + monthlyCosts <= 0) issues.push('no-amounts');
  if (taxRateBps > MAX_PARTIAL_RATE_BPS) issues.push('tax');
  if (workdays <= 0 || workdayMilli <= 0) issues.push('no-days');
  if (billableRateBps < MIN_BILLABLE_BPS) issues.push('no-billable');
  if (marginBps > MAX_PARTIAL_RATE_BPS) issues.push('margin');
  if (issues.length > 0) return { issues };

  const full = BigInt(FULL_RATE_BPS);
  const kept = full - BigInt(taxRateBps);
  // Only divided once, at the end, so that nothing is lost to rounding on the way.
  const yearly =
    BigInt(MONTHS_PER_YEAR) * (BigInt(monthlyNet) * full + BigInt(monthlyCosts) * kept);
  const time = BigInt(workdays) * BigInt(workdayMilli) * BigInt(billableRateBps);
  const amount = yearly * BigInt(QUANTITY_SCALE) * full;
  const divisor = kept * time;
  const base = Number(divide(amount, divisor));
  const sale = Number(divide(amount * full, divisor * (full - BigInt(marginBps))));
  if (sale > LIMITS.unitAmount) return { issues: ['too-high'] };
  return { base, sale, workdays, billableMilli: Number(divide(time, full)) };
}
