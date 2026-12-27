import { packageName } from '../../document/text';
import type { SendIssue } from '../../domain/send-check';
import { useI18n } from '../../i18n/useI18n';

/** Says what is wrong with a quote that is about to be sent. */
export function useIssueText() {
  const i18n = useI18n();
  const { t } = i18n;
  const nameOf = (title: string) => title.trim() || t('margin.untitledItem');
  return (issue: SendIssue): string => {
    if (typeof issue === 'string') return t(`send.blocker.${issue}`);
    switch (issue.kind) {
      case 'line-discount-capped':
        return t('send.warning.line-discount-capped', { title: nameOf(issue.itemTitle) });
      case 'lines-without-price':
        return t('send.warning.lines-without-price', {
          titles: issue.itemTitles.map(nameOf).join(', '),
        });
      case 'same-packages':
        return t('send.warning.same-packages', {
          names: issue.names.map((tier) => packageName(tier, i18n)).join(', '),
        });
      default:
        return t(`send.warning.${issue.kind}`);
    }
  };
}
