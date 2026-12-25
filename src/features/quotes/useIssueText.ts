import type { SendIssue } from '../../domain/send-check';
import { useI18n } from '../../i18n/useI18n';

/** Says what is wrong with a quote that is about to be sent. */
export function useIssueText() {
  const { t } = useI18n();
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
      default:
        return t(`send.warning.${issue.kind}`);
    }
  };
}
