import type { ReactNode } from 'react';
import { sum } from '../../domain/money';
import type { MarginAnalysis } from '../../domain/margin';
import type { Pricing } from '../../domain/pricing';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../../ui/Icon';
import { useActivePackageName } from '../useActivePackageName';
import { CostBar, CostLabel, ProfitLabel } from '../CostBar';

interface RowProps {
  label: ReactNode;
  value: string;
  strong?: boolean;
}

function Row({ label, value, strong = false }: RowProps) {
  return (
    <div
      className={`flex justify-between gap-4 py-1 ${strong ? 'mt-1 border-t border-current/20 pt-2 text-base font-semibold' : ''}`}
    >
      <dt>{label}</dt>
      <dd className="text-right whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

export function TotalsPanel({ quote, pricing }: { quote: Quote; pricing: Pricing }) {
  const { t, formatMoney, formatRate } = useI18n();
  const packageName = useActivePackageName(quote);
  const money = (amount: number) => formatMoney(amount, quote.currency);
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-4 text-sm">
      <h2 className="mb-2 text-base font-semibold wrap-anywhere">
        {t('totals.title')}
        {packageName !== null && `: ${packageName}`}
      </h2>
      <dl>
        <Row label={t('totals.subtotal')} value={money(pricing.subtotal)} />
        {pricing.quoteDiscount > 0 && (
          <Row label={t('totals.discount')} value={money(-pricing.quoteDiscount)} />
        )}
        <Row label={t('detail.netTotal')} value={money(pricing.netTotal)} />
        {pricing.taxes.map((tax) => (
          <Row
            key={tax.rateBps}
            label={t('totals.taxRate', { rate: formatRate(tax.rateBps) })}
            value={money(tax.amount)}
          />
        ))}
        {quote.withholding.enabled && (
          <Row
            label={t('totals.withholding', { rate: formatRate(quote.withholding.rateBps) })}
            value={money(-pricing.withholding)}
          />
        )}
        <Row strong label={t('detail.payable')} value={money(pricing.payable)} />
      </dl>
      {pricing.optionalLines.length > 0 && (
        <p className="mt-2 flex justify-between gap-4 text-stone-600">
          <span>{t('totals.optional')}</span>
          <span className="tabular-nums">
            {money(sum(pricing.optionalLines.map((line) => line.net)))}
          </span>
        </p>
      )}
    </section>
  );
}

interface MarginPanelProps {
  quote: Quote;
  margin: MarginAnalysis;
  /** What can be done about it. */
  children?: ReactNode;
}

/** INTERNAL. Deliberately looks nothing like the parts of the page a client will see. */
export function MarginPanel({ quote, margin, children }: MarginPanelProps) {
  const { t, formatMoney, formatRate } = useI18n();
  const money = (amount: number) => formatMoney(amount, quote.currency);
  const packageName = useActivePackageName(quote);
  const titles = new Map(
    quote.sections.flatMap(({ items }) => items.map((item) => [item.id, item.title])),
  );
  return (
    <section className="rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 p-4 text-sm text-amber-950">
      <h2 className="flex items-center gap-2 text-base font-semibold wrap-anywhere">
        <Icon name="lock" />
        {t('margin.title')}
        {packageName !== null && `: ${packageName}`}
      </h2>
      <p className="mt-0.5 mb-2 font-medium">{t('margin.private')}</p>
      <dl>
        <Row label={t('margin.revenue')} value={money(margin.revenue)} />
        <Row label={<CostLabel />} value={money(margin.cost)} />
        <Row
          strong
          label={<ProfitLabel profit={margin} />}
          value={money(Math.abs(margin.profit))}
        />
        <Row
          label={t('margin.ratio')}
          value={margin.marginRatio === null ? '–' : formatRate(margin.marginRatio * 10_000)}
        />
      </dl>
      <CostBar profit={margin} />
      {margin.itemIdsMissingCost.length > 0 && (
        <div className="mt-3 border-t border-amber-300 pt-3">
          <p className="font-medium">{t('margin.missing')}</p>
          <ul className="mt-1 list-disc pl-5">
            {margin.itemIdsMissingCost.map((id) => (
              <li key={id} className="break-words">
                {titles.get(id) || t('margin.untitledItem')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}
