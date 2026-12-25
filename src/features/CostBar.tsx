/** INTERNAL. How cost and profit share the revenue; for the panels only the author sees. */
import { costShare, type Profit } from '../domain/margin';
import { useI18n } from '../i18n/useI18n';
import { ShareBar, Swatch } from '../ui/ShareBar';

const COST = 'bg-amber-800';
const PROFIT = 'bg-emerald-600';

/** With a loss there is no profit to show: the cost fills the bar, and the label says "loss". */
export function CostBar({ profit }: { profit: Profit }) {
  const cost = costShare(profit);
  if (cost === null) return null;
  return (
    <ShareBar
      className="my-3"
      shares={[
        { key: 'cost', amount: cost, color: COST },
        { key: 'profit', amount: 1 - cost, color: PROFIT },
      ]}
    />
  );
}

export function CostLabel() {
  const { t } = useI18n();
  return (
    <>
      <Swatch color={COST} />
      {t('margin.cost')}
    </>
  );
}

/** Goes with the absolute amount, as "loss" already says which way it went. */
export function ProfitLabel({ profit }: { profit: Profit }) {
  const { t } = useI18n();
  if (profit.profit < 0) return t('margin.loss');
  return (
    <>
      <Swatch color={PROFIT} />
      {t('margin.profit')}
    </>
  );
}
