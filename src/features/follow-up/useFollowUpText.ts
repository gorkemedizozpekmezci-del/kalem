import type { FollowUp } from '../../domain/follow-up';
import { useI18n } from '../../i18n/useI18n';

/** Such as "5 days without a reply · 2 days left". */
export function useFollowUpText() {
  const { t } = useI18n();
  return ({ waitingDays, daysLeft }: FollowUp): string =>
    [
      ...(waitingDays === null ? [] : [t('followUp.waiting', { count: waitingDays })]),
      ...(daysLeft === null
        ? []
        : [
            daysLeft === 0
              ? t('followUp.left.today')
              : daysLeft === 1
                ? t('followUp.left.tomorrow')
                : t('followUp.left', { count: daysLeft }),
          ]),
    ].join(' · ');
}
