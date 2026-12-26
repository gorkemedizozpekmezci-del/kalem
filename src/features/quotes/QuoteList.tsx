import { followUpOf } from '../../domain/follow-up';
import { isExpired, type QuoteFamily } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { computePricing } from '../../domain/pricing';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { useFollowUpText } from '../follow-up/useFollowUpText';
import { StatusBadge } from './StatusBadge';

interface QuoteListProps {
  families: QuoteFamily[];
  selectedNumber: string | null;
  today: string;
  onSelect: (number: string) => void;
  onFollowUp: (quote: Quote) => void;
}

export function QuoteList({
  families,
  selectedNumber,
  today,
  onSelect,
  onFollowUp,
}: QuoteListProps) {
  const describe = useFollowUpText();
  const { t, formatDate, formatMoney } = useI18n();
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-b border-stone-200 text-left text-xs text-stone-600">
          <th className="px-3 py-2.5 font-medium sm:px-4">{t('quotes.column.quote')}</th>
          <th className="hidden px-4 py-2.5 font-medium sm:table-cell">
            {t('quotes.column.status')}
          </th>
          <th className="hidden px-4 py-2.5 font-medium md:table-cell">
            {t('quotes.column.validUntil')}
          </th>
          <th className="px-3 py-2.5 text-right font-medium sm:px-4">
            {t('quotes.column.payable')}
          </th>
        </tr>
      </thead>
      <tbody>
        {families.map(({ number, current }) => {
          const isSelected = number === selectedNumber;
          const title = current.title || t('quotes.untitled');
          const followUp = followUpOf(current, today);
          const badge = <StatusBadge status={current.status} expired={isExpired(current, today)} />;
          return (
            <tr
              key={number}
              className={`relative border-b border-stone-100 last:border-0 ${isSelected ? 'bg-brand-tint' : 'hover:bg-paper'}`}
            >
              {/* Not `break-words`: in a table, that would still make room for the longest word. */}
              <td className="px-3 py-3 wrap-anywhere sm:px-4">
                {/* The button covers the whole row, so the row is one click target. */}
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    onSelect(number);
                  }}
                  className="block text-left font-medium after:absolute after:inset-0"
                >
                  {title}
                </button>
                <span className="mt-0.5 block text-xs text-stone-600">
                  <span className="whitespace-nowrap tabular-nums">
                    {formatQuoteNumber(current)}
                  </span>
                  {' · '}
                  {current.client.company || current.client.name || t('quotes.noClient')}
                </span>
                {followUp && (
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-stone-700">
                    {describe(followUp)}
                    {/* Above the button that covers the row. */}
                    <button
                      type="button"
                      aria-label={t('followUp.open.for', { title })}
                      className="relative z-10 min-h-6 font-medium text-brand underline underline-offset-2"
                      onClick={() => {
                        onFollowUp(current);
                      }}
                    >
                      {t('followUp.open')}
                    </button>
                  </span>
                )}
                {/* Narrow screens have no room for a column of its own. */}
                <span className="mt-1.5 block sm:hidden">{badge}</span>
              </td>
              <td className="hidden px-4 py-3 sm:table-cell">{badge}</td>
              <td className="hidden px-4 py-3 whitespace-nowrap text-stone-700 md:table-cell">
                {formatDate(current.validUntil)}
              </td>
              <td className="px-3 py-3 text-right font-medium whitespace-nowrap tabular-nums sm:px-4">
                {formatMoney(computePricing(current).payable, current.currency)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
