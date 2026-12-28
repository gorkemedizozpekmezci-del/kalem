import type { Receivables as ReceivablesOf } from '../../domain/payments';
import type { Outcome, Overview } from '../../domain/statistics';
import type { MessageKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { ShareBar, Swatch } from '../../ui/ShareBar';
import { BalanceList } from '../payments/BalanceList';
import { Card } from './Card';

export const OUTCOMES: Record<Outcome, MessageKey> = {
  draft: 'status.draft',
  pending: 'overview.pending',
  expired: 'status.expired',
  approved: 'status.approved',
  rejected: 'status.rejected',
};
const COLORS: Record<Outcome, string> = {
  draft: 'bg-stone-400',
  pending: 'bg-sky-700',
  expired: 'bg-amber-600',
  approved: 'bg-emerald-600',
  rejected: 'bg-red-700',
};
export const OUTCOME_ORDER = Object.keys(OUTCOMES) as Outcome[];

export function Counts({ overview }: { overview: Overview }) {
  const { t, formatRate } = useI18n();
  const { approved, decided, ratio } = overview.acceptance;
  return (
    <Card title={t('overview.counts', { count: overview.total })} note={t('overview.counts.note')}>
      <ShareBar
        className="mb-5"
        shares={OUTCOME_ORDER.map((outcome) => ({
          key: outcome,
          amount: overview.counts[outcome],
          color: COLORS[outcome],
        }))}
      />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
        {OUTCOME_ORDER.map((outcome) => (
          <div key={outcome} className="flex flex-col-reverse justify-end">
            <dt className="text-sm text-stone-600">
              <Swatch color={COLORS[outcome]} />
              {t(OUTCOMES[outcome])}
            </dt>
            <dd className="text-2xl font-semibold tabular-nums">{overview.counts[outcome]}</dd>
          </div>
        ))}
        <div className="flex flex-col-reverse justify-end">
          <dt className="text-sm text-stone-600">
            {t('overview.acceptance')}
            {ratio !== null && (
              <span className="tabular-nums"> ({t('overview.ratio', { approved, decided })})</span>
            )}
          </dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {/* In whole percent: more would suggest a precision that few quotes do not have. */}
            {ratio === null ? '–' : formatRate(Math.round(ratio * 100) * 100)}
          </dd>
        </div>
      </dl>
      {overview.withDraftRevision > 0 && (
        <p className="mt-4 text-sm text-stone-700">
          {t(overview.withDraftRevision === 1 ? 'overview.revising.one' : 'overview.revising', {
            count: overview.withDraftRevision,
          })}
        </p>
      )}
    </Card>
  );
}

const HEAD = 'py-2 pl-2 text-right font-medium sm:pl-4 first:pl-0 first:text-left';
const CELL = 'py-2 pl-2 text-right wrap-anywhere tabular-nums sm:pl-4';
const ROW_HEAD = 'py-2 text-left font-medium';

interface AmountsProps {
  overview: Overview;
  title: string;
  /** Shown while no quote is waiting or approved. */
  empty: string;
}

/** Without VAT, one row per currency. */
export function Amounts({ overview, title, empty }: AmountsProps) {
  const { t, formatMoney } = useI18n();
  return (
    <Card title={title} note={t('overview.amounts.note')}>
      {overview.currencies.length === 0 ? (
        <p className="text-sm text-stone-700">{empty}</p>
      ) : (
        <table className="w-full max-w-2xl text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-xs text-stone-600">
              <th scope="col" className={HEAD}>
                {t('editor.currency')}
              </th>
              <th scope="col" className={HEAD}>
                {t('overview.pending')}
              </th>
              <th scope="col" className={HEAD}>
                {t('status.approved')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {overview.currencies.map(({ currency, pending, approved }) => (
              <tr key={currency}>
                <th scope="row" className={ROW_HEAD}>
                  {currency}
                </th>
                <td className={CELL}>{formatMoney(pending.net, currency)}</td>
                <td className={CELL}>{formatMoney(approved.net, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

interface ReceivablesProps {
  receivables: { currencies: ReceivablesOf[]; foreignCount: number };
  /** Shown while no quote is approved. */
  empty: string;
  /** What the total is called. */
  totalLabel?: string;
}

/** What was agreed, received and is left, apart for every currency. */
export function Receivables({
  receivables: { currencies, foreignCount },
  empty,
  totalLabel,
}: ReceivablesProps) {
  const { t } = useI18n();
  return (
    <>
      {currencies.length === 0 ? (
        <p className="text-sm text-stone-700">{empty}</p>
      ) : (
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {currencies.map((entry) => (
            <div key={entry.currency}>
              <h3 className="mb-1 text-sm font-semibold">{entry.currency}</h3>
              <BalanceList balance={entry} {...(totalLabel !== undefined && { totalLabel })} />
            </div>
          ))}
        </div>
      )}
      {foreignCount > 0 && (
        <p className="mt-3 text-sm text-stone-700">{t('doc.summary.foreign')}</p>
      )}
    </>
  );
}
