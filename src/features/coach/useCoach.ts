import { useMemo } from 'react';
import { packageName } from '../../document/text';
import { coachQuote, type CoachRule, type CoachTip } from '../../domain/coach';
import type { Quote } from '../../domain/quote';
import type { Settings } from '../../domain/workspace';
import { useI18n } from '../../i18n/useI18n';
import { useRedLine } from '../negotiation/red-line';
import { usePrivacy } from '../privacy';
import { useWorkspace } from '../workspace';

/** Without the rules about costs while those are hidden: they are not looked at in the first place. */
export function useCoach(quote: Quote, today: string): CoachTip[] {
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const { coach, hourlyRate, workdayMilli } = useWorkspace((state) => state.settings);
  const [redLineBps] = useRedLine();
  return useMemo(() => {
    if (!coach.isEnabled) return [];
    const costs = isMarginHidden ? null : { redLineBps, hourlyRate, workdayMilli };
    return coachQuote(quote, { today, mutedRules: coach.mutedRules, costs });
  }, [quote, today, coach, hourlyRate, workdayMilli, redLineBps, isMarginHidden]);
}

export function useTipText() {
  const i18n = useI18n();
  const { t, formatDate, formatMoney, formatRate } = i18n;
  const list = (titles: string[]) =>
    titles.map((title) => title.trim() || t('margin.untitledItem')).join(', ');
  return (tip: CoachTip, quote: Pick<Quote, 'currency'>): string => {
    switch (tip.rule) {
      case 'short-validity':
      case 'long-validity':
        return t(`coach.tip.${tip.rule}`, { date: formatDate(tip.until) });
      case 'missing-cost':
        return t('coach.tip.missing-cost', { titles: list(tip.itemTitles) });
      case 'below-rate':
        return t('coach.tip.below-rate', {
          rate: formatMoney(tip.base, quote.currency),
          titles: list(tip.itemTitles),
        });
      case 'low-margin': {
        const params = {
          margin: formatRate(tip.marginRatio * 10_000),
          limit: formatRate(tip.redLineBps),
        };
        return tip.tier
          ? t('coach.tip.low-margin.package', { ...params, name: packageName(tip.tier, i18n) })
          : t('coach.tip.low-margin', params);
      }
      default:
        return t(`coach.tip.${tip.rule}`);
    }
  };
}

export const withRule = (
  coach: Settings['coach'],
  rule: CoachRule,
  isShown: boolean,
): Settings['coach'] => {
  const others = coach.mutedRules.filter((muted) => muted !== rule);
  return { ...coach, mutedRules: isShown ? others : [...others, rule] };
};
