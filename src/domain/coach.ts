/**
 * Hints for a better quote. Fixed rules, no guessing: each one looks for one thing and says why it
 * matters. Unlike what `send-check.ts` finds, none of them is a mistake, and none stops the author.
 */
import { daysBetween } from './dates';
import { computeHourlyRate, type RateInputs } from './hourly-rate';
import { evaluate } from './negotiation';
import { isInPackage, withPackage } from './packages';
import { isCounted } from './pricing';
import { QUANTITY_SCALE, type LineItem, type Quote } from './quote';
import { computeTimeline } from './schedule';
import { foldForSearch } from './search';
import type { QuotePart } from './send-check';

const OPEN_RULES = [
  'no-payment-plan',
  'pay-at-end',
  'payment-date-passed',
  'no-revision-limit',
  'no-scope',
  'no-schedule',
  'start-passed',
  'short-validity',
  'long-validity',
] as const;
/** INTERNAL. About costs, so they are not even looked at while costs are hidden. */
const COST_RULES = ['missing-cost', 'low-margin', 'below-rate'] as const;

export const coachRules = (withCosts: boolean): readonly CoachRule[] =>
  withCosts ? [...OPEN_RULES, ...COST_RULES] : OPEN_RULES;

export type CoachRule = (typeof OPEN_RULES)[number] | (typeof COST_RULES)[number];

type Plain =
  | 'no-payment-plan'
  | 'pay-at-end'
  | 'payment-date-passed'
  | 'no-revision-limit'
  | 'no-scope'
  | 'no-schedule'
  | 'start-passed';

export type CoachTip =
  | { rule: Plain }
  | { rule: 'short-validity' | 'long-validity'; until: string }
  | { rule: 'missing-cost'; itemTitles: string[] }
  | {
      rule: 'low-margin';
      marginRatio: number;
      redLineBps: number;
      /** The one with the lowest margin. `null` in a quote without packages. */
      tier: { position: number; name: string } | null;
    }
  | { rule: 'below-rate'; base: number; itemTitles: string[] };

/** INTERNAL. What only the author knows. */
export interface CostFacts {
  redLineBps: number;
  hourlyRate: RateInputs | null;
  workdayMilli: number;
}

interface CoachOptions {
  today: string;
  mutedRules: readonly string[];
  /** `null` while costs are hidden. */
  costs: CostFacts | null;
}

const SHORT_VALIDITY_DAYS = 7;
const LONG_VALIDITY_DAYS = 60;
/** In either language, as terms may be in both. On text without case and accents. */
const REVISION_WORDS = /revizyon|revize|revision|duzeltme|degisiklik|rounds? of (changes|feedback)/;

export function coachQuote(quote: Quote, { today, mutedRules, costs }: CoachOptions): CoachTip[] {
  const items = quote.sections.flatMap((section) => section.items);
  // As long as there is no price, the author is still at the beginning.
  if (!items.some((item) => isCounted(item) && item.unitPrice > 0)) return [];

  const until = quote.validUntil;

  const checks: Record<CoachRule, () => CoachTip | null> = {
    'no-payment-plan': () =>
      quote.paymentStages.length === 0 ? { rule: 'no-payment-plan' } : null,
    'pay-at-end': () => (isPaidAtEnd(quote) ? { rule: 'pay-at-end' } : null),
    'payment-date-passed': () =>
      quote.paymentStages.some(({ due }) => due.kind === 'date' && due.date < today)
        ? { rule: 'payment-date-passed' }
        : null,
    'no-revision-limit': () =>
      REVISION_WORDS.test(foldForSearch(textOf(quote, items)))
        ? null
        : { rule: 'no-revision-limit' },
    'no-scope': () =>
      quote.notes.trim() === '' && items.every(({ description }) => description.trim() === '')
        ? { rule: 'no-scope' }
        : null,
    'no-schedule': () => (quote.schedule.milestones.length === 0 ? { rule: 'no-schedule' } : null),
    'start-passed': () => {
      const { startDate, milestones } = quote.schedule;
      const hasPassed = startDate !== null && milestones.length > 0 && startDate < today;
      return hasPassed ? { rule: 'start-passed' } : null;
    },
    'short-validity': () => {
      const days = daysBetween(today, until);
      // Once it is over, that is a warning of its own.
      return days >= 0 && days < SHORT_VALIDITY_DAYS ? { rule: 'short-validity', until } : null;
    },
    'long-validity': () => {
      const days = daysBetween(today, until);
      return days > LONG_VALIDITY_DAYS ? { rule: 'long-validity', until } : null;
    },
    'missing-cost': () => {
      // Without any cost, the author does not want to know the margin.
      const missing = items.filter((item) => isCounted(item) && item.unitCost === null);
      return missing.length === 0 || items.every(({ unitCost }) => unitCost === null)
        ? null
        : { rule: 'missing-cost', itemTitles: missing.map(({ title }) => title) };
    },
    'low-margin': () => costs && lowestMargin(quote, items, costs.redLineBps),
    'below-rate': () => costs && belowRate(quote, items, costs),
  };
  return coachRules(costs !== null)
    .filter((rule) => !mutedRules.includes(rule))
    .flatMap((rule) => checks[rule]() ?? []);
}

/** Where to follow a hint. */
export function partOfTip({ rule }: CoachTip): QuotePart {
  switch (rule) {
    case 'no-payment-plan':
    case 'pay-at-end':
    case 'payment-date-passed':
      return 'payment';
    case 'no-revision-limit':
      return 'texts';
    case 'no-schedule':
    case 'start-passed':
      return 'schedule';
    case 'short-validity':
    case 'long-validity':
      return 'general';
    default:
      return 'items';
  }
}

const textOf = ({ terms, notes }: Quote, items: readonly LineItem[]) =>
  [terms, notes, ...items.flatMap(({ title, description }) => [title, description])].join('\n');

/** Whether every payment is due when the work is done. Unknown without a schedule. */
function isPaidAtEnd({ paymentStages, schedule }: Quote): boolean {
  const { milestones, totalDays, endDate } = computeTimeline(schedule);
  const last = new Set(
    milestones.filter(({ endDay }) => endDay === totalDays).map(({ milestoneId }) => milestoneId),
  );
  const stages = paymentStages.filter(({ shareBps }) => shareBps > 0);
  return (
    stages.length > 0 &&
    stages.every(({ due }) => {
      if (due.kind === 'milestone') return last.has(due.milestoneId);
      return due.kind === 'date' && endDate !== null && due.date >= endDate;
    })
  );
}

function lowestMargin(
  quote: Quote,
  items: readonly LineItem[],
  redLineBps: number,
): CoachTip | null {
  const offers = quote.packages?.tiers.map(({ id, name }, index) => ({
    tier: { position: index + 1, name },
    offer: withPackage(quote, id),
    content: items.filter((item) => isInPackage(item, id)),
  })) ?? [{ tier: null, offer: quote, content: items }];
  let lowest: { ratio: number; tier: (typeof offers)[number]['tier'] } | null = null;
  for (const { tier, offer, content } of offers) {
    if (!content.some((item) => isCounted(item) && item.unitCost !== null)) continue;
    const { profit, standing } = evaluate(offer, redLineBps);
    const ratio = profit.marginRatio;
    if (standing === 'ok' || ratio === null) continue;
    if (!lowest || ratio < lowest.ratio) lowest = { ratio, tier };
  }
  return lowest && { rule: 'low-margin', marginRatio: lowest.ratio, redLineBps, tier: lowest.tier };
}

function belowRate(
  quote: Quote,
  items: readonly LineItem[],
  { hourlyRate, workdayMilli }: CostFacts,
): CoachTip | null {
  if (hourlyRate?.currency !== quote.currency) return null;
  const rate = computeHourlyRate(hourlyRate, workdayMilli);
  if ('issues' in rate) return null;
  const cheap = items.filter(({ unit, unitPrice }) => {
    if (unit === 'fixed' || unitPrice === 0) return false;
    // The base is rounded, so a day may be one minor unit below it.
    return unit === 'hour'
      ? unitPrice < rate.base
      : unitPrice * QUANTITY_SCALE < rate.base * workdayMilli - QUANTITY_SCALE;
  });
  return cheap.length === 0
    ? null
    : { rule: 'below-rate', base: rate.base, itemTitles: cheap.map(({ title }) => title) };
}
