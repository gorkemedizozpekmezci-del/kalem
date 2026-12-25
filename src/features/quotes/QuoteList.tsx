import { isExpired, type QuoteFamily } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { computePricing } from '../../domain/pricing';
import { useI18n } from '../../i18n/useI18n';
import { StatusBadge } from './StatusBadge';

interface QuoteListProps {
  families: QuoteFamily[];
  selectedNumber: string | null;
  today: string;
  onSelect: (number: string) => void;
}

export function QuoteList({ families, selectedNumber, today, onSelect }: QuoteListProps) {
  const { t, formatDate, formatMoney } = useI18n();
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-left text-xs text-slate-600">
          <th className="px-4 py-2.5 font-medium">{t('quotes.column.quote')}</th>
          <th className="px-4 py-2.5 font-medium">{t('quotes.column.status')}</th>
          <th className="hidden px-4 py-2.5 font-medium md:table-cell">
            {t('quotes.column.validUntil')}
          </th>
          <th className="px-4 py-2.5 text-right font-medium">{t('quotes.column.payable')}</th>
        </tr>
      </thead>
      <tbody>
        {families.map(({ number, current }) => {
          const isSelected = number === selectedNumber;
          return (
            <tr
              key={number}
              className={`relative border-b border-slate-100 last:border-0 ${isSelected ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
            >
              <td className="px-4 py-3">
                {/* The button covers the whole row, so the row is one click target. */}
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    onSelect(number);
                  }}
                  className="block text-left font-medium break-words after:absolute after:inset-0"
                >
                  {current.title || t('quotes.untitled')}
                </button>
                <span className="mt-0.5 block text-xs text-slate-600">
                  <span className="whitespace-nowrap tabular-nums">
                    {formatQuoteNumber(current)}
                  </span>
                  {' · '}
                  {current.client.company || current.client.name || t('quotes.noClient')}
                </span>
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={current.status} expired={isExpired(current, today)} />
              </td>
              <td className="hidden px-4 py-3 whitespace-nowrap text-slate-700 md:table-cell">
                {formatDate(current.validUntil)}
              </td>
              <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                {formatMoney(computePricing(current).payable, current.currency)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
