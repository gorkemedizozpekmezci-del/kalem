import type { Balance } from '../../domain/payments';
import { useI18n } from '../../i18n/useI18n';
import { ShareBar, Swatch } from '../../ui/ShareBar';

const RECEIVED = 'bg-emerald-600';
const REMAINING = 'bg-stone-400';

type BalanceListProps = {
  balance: Pick<Balance, 'currency' | 'payable' | 'received' | 'remaining' | 'overpaid'>;
  /** What the total is called, if not "Total payable". */
  totalLabel?: string;
};

/** Agreed, received and left, in numbers and as a bar. */
export function BalanceList({ balance, totalLabel }: BalanceListProps) {
  const { t, formatMoney } = useI18n();
  const money = (amount: number) => formatMoney(amount, balance.currency);
  return (
    <>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm [&>dd]:text-right [&>dd]:tabular-nums">
        <dt>{totalLabel ?? t('detail.payable')}</dt>
        <dd>{money(balance.payable)}</dd>
        <dt>
          <Swatch color={RECEIVED} />
          {t('payments.received')}
        </dt>
        <dd>{money(balance.received)}</dd>
        {balance.overpaid > 0 && (
          <>
            <dt>{t('doc.summary.overpaid')}</dt>
            <dd>{money(balance.overpaid)}</dd>
          </>
        )}
        <dt className="font-semibold">
          <Swatch color={REMAINING} />
          {t('payments.remaining')}
        </dt>
        <dd className="font-semibold">{money(balance.remaining)}</dd>
      </dl>
      <ShareBar
        className="mt-2"
        shares={[
          { key: 'received', amount: balance.received, color: RECEIVED },
          { key: 'remaining', amount: balance.remaining, color: REMAINING },
        ]}
      />
    </>
  );
}
