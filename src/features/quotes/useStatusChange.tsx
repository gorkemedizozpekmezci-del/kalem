import { useState, type ReactNode } from 'react';
import { packageName } from '../../document/text';
import { activePackageId, withPackage } from '../../domain/packages';
import { computePricing } from '../../domain/pricing';
import type { Quote, QuoteStatus } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { runAction } from '../../ui/notice';
import { RadioCard } from '../../ui/RadioCard';
import { workspace } from '../workspace';

/** Changes the status of a quote that was sent. An approval asks for the package, if there are any. */
export function useStatusChange(
  quote: Quote,
): [change: (status: QuoteStatus) => void, dialog: ReactNode] {
  const { t } = useI18n();
  const [isAsking, setIsAsking] = useState(false);
  const change = (status: QuoteStatus) => {
    if (status === 'approved' && quote.packages) setIsAsking(true);
    else runAction(t, () => workspace.setStatus(quote.number, status));
  };
  const dialog = isAsking && (
    <ApproveDialog
      quote={quote}
      onClose={() => {
        setIsAsking(false);
      }}
    />
  );
  return [change, dialog];
}

function ApproveDialog({ quote, onClose }: { quote: Quote; onClose: () => void }) {
  const i18n = useI18n();
  const { t, formatMoney } = i18n;
  const [chosenId, setChosenId] = useState(activePackageId(quote));
  return (
    <Dialog
      title={t('approve.title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            icon="check"
            variant="primary"
            onClick={() => {
              runAction(t, () => workspace.setStatus(quote.number, 'approved', chosenId), onClose);
            }}
          >
            {t('detail.markAs.approved')}
          </Button>
        </>
      }
    >
      <p>{t('approve.body')}</p>
      <div role="radiogroup" aria-label={t('packages.title')} className="mt-3 grid gap-2">
        {quote.packages?.tiers.map(({ id, name }, index) => {
          const { payable } = computePricing(withPackage(quote, id));
          return (
            <RadioCard
              key={id}
              name="package"
              title={packageName({ position: index + 1, name }, i18n)}
              hint={`${t('detail.payable')}: ${formatMoney(payable, quote.currency)}`}
              checked={id === chosenId}
              onSelect={() => {
                setChosenId(id);
              }}
            />
          );
        })}
      </div>
    </Dialog>
  );
}
