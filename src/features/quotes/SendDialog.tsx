import { hasSignature } from '../../domain/client-quote';
import { toLocalIsoDate } from '../../domain/dates';
import type { QuoteFamily } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { checkBeforeSending } from '../../domain/send-check';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { clearNotice, runAction, showNotice } from '../../ui/notice';
import { navigate, quoteHref } from '../../ui/route';
import { useCoach, useTipText } from '../coach/useCoach';
import { workspace } from '../workspace';
import { useIssueText } from './useIssueText';

interface SendDialogProps {
  family: QuoteFamily;
  /** Whether the quote is open behind the dialog, with its files at hand. */
  isQuoteOpen?: boolean;
  onClose: () => void;
}

export function SendDialog({ family, isQuoteOpen = false, onClose }: SendDialogProps) {
  const { t } = useI18n();
  const number = formatQuoteNumber(family.current);
  const today = toLocalIsoDate(new Date());
  const { blockers, warnings } = checkBeforeSending(family.current, today);

  const describe = useIssueText();
  const tips = useCoach(family.current, today);
  const describeTip = useTipText();

  if (blockers.length > 0) {
    return (
      <Dialog
        title={t('send.blocked.title', { number })}
        onClose={onClose}
        actions={
          <Button variant="primary" onClick={onClose}>
            {t('common.close')}
          </Button>
        }
      >
        <ul className="list-disc space-y-1 pl-5">
          {blockers.map((blocker) => (
            <li key={blocker}>{describe(blocker)}</li>
          ))}
        </ul>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={t('send.title', { number })}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            icon="lock"
            variant="primary"
            onClick={() => {
              onClose();
              runAction(
                t,
                () => workspace.setStatus(family.number, 'sent'),
                () => {
                  showNotice(
                    'success',
                    t(isQuoteOpen ? 'send.done' : 'send.done.elsewhere', { number }),
                    isQuoteOpen
                      ? undefined
                      : {
                          label: t('detail.view'),
                          run: () => {
                            clearNotice();
                            navigate(quoteHref(family.current.id));
                          },
                        },
                  );
                },
              );
            }}
          >
            {t('detail.markAs.sent')}
          </Button>
        </>
      }
    >
      <p className="font-semibold text-stone-900">{t('send.noEmail')}</p>
      <p className="mt-2">{t('send.body')}</p>
      <p className="mt-2">{t(hasSignature(family.current) ? 'send.signed' : 'send.unsigned')}</p>
      {warnings.length > 0 && (
        <div className="mt-4 rounded-md bg-amber-100 px-3 py-2.5 text-amber-950">
          <p className="font-medium">{t('send.warnings')}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {warnings.map((warning, index) => (
              <li key={index}>{describe(warning)}</li>
            ))}
          </ul>
        </div>
      )}
      {tips.length > 0 && (
        <div className="mt-4 rounded-md bg-stone-100 px-3 py-2.5 text-stone-800">
          <p className="font-medium">{t('coach.hint')}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 wrap-anywhere">
            {tips.map((tip) => (
              <li key={tip.rule}>{describeTip(tip, family.current)}</li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
