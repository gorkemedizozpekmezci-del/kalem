/** INTERNAL. Looks like the other panels that only the author sees. */
import type { ReactNode } from 'react';
import { deviationBps, type Scorecard } from '../../domain/scorecard';
import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../../ui/Icon';
import { CalibrationNote } from './CalibrationNote';

/**
 * On phones, the name of a row is on a line of its own, so that amounts stay in one piece. A table
 * that is laid out like that is no table to browsers any more, hence the roles.
 */
const NARROW =
  'max-sm:block max-sm:[&>*]:block max-sm:[&_tr]:grid max-sm:[&_tr]:grid-cols-[3fr_3fr_2.2fr] max-sm:text-[0.8125rem] max-sm:[&_tr>:first-child]:col-span-3';
const HEAD = 'py-1.5 pl-2 text-right font-medium';
const CELL = 'py-1.5 pl-2 text-right align-top wrap-anywhere tabular-nums';

export function ScorecardPanel({ card, isCompleted }: { card: Scorecard; isCompleted: boolean }) {
  const { t, formatMoney, formatRate, formatDecimal, formatQuantity } = useI18n();
  const { estimate, actual, time, perHour, currency } = card;
  const money = (amount: number) => formatMoney(amount, currency);
  const hours = (milli: number) => formatQuantity(milli, 'hour');
  const signed = (value: number, text: string) => (value > 0 ? `+${text}` : text);
  const deviation = (bps: number | null) => (bps === null ? '–' : signed(bps, formatRate(bps)));
  const ratio = (value: number | null) => (value === null ? '–' : formatRate(value * 10_000));
  const points =
    estimate.marginRatio === null || actual.marginRatio === null
      ? null
      : Math.round((actual.marginRatio - estimate.marginRatio) * 1_000) + 0;

  return (
    <section className="min-w-0 rounded-lg border-2 lg:sticky lg:top-4 border-dashed border-amber-500 bg-amber-50 p-4 text-sm text-amber-950 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Icon name="lock" />
        {t('job.scorecard')}
      </h2>
      {!card.hasActuals ? (
        <p className="mt-2">{t('job.scorecard.empty')}</p>
      ) : (
        <>
          <table role="table" className={`mt-2 w-full ${NARROW}`}>
            <thead role="rowgroup">
              <tr role="row" className="border-b border-amber-300 text-xs">
                <td role="cell" className="max-sm:hidden" />
                <th role="columnheader" scope="col" className={HEAD}>
                  {t('job.estimate')}
                </th>
                <th role="columnheader" scope="col" className={HEAD}>
                  {t('job.actual')}
                </th>
                <th role="columnheader" scope="col" className={HEAD}>
                  {t('job.deviation')}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-amber-200">
              {time && (
                <Row
                  label={t('job.time')}
                  cells={[hours(time.estimated), hours(time.actual), deviation(time.bps)]}
                />
              )}
              <Row
                label={t('margin.cost')}
                cells={[
                  money(estimate.cost),
                  money(actual.cost),
                  deviation(deviationBps(estimate.cost, actual.cost)),
                ]}
              />
              <Row
                label={t('job.profit')}
                cells={[
                  money(estimate.profit),
                  money(actual.profit),
                  deviation(deviationBps(estimate.profit, actual.profit)),
                ]}
              />
              <Row
                label={t('margin.ratio')}
                cells={[
                  ratio(estimate.marginRatio),
                  ratio(actual.marginRatio),
                  points === null
                    ? '–'
                    : t('job.points', { points: signed(points, formatDecimal(points, 1)) }),
                ]}
              />
            </tbody>
          </table>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-t border-amber-300 pt-3 [&>dd]:text-right [&>dd]:tabular-nums">
            <dt>{t('margin.revenue')}</dt>
            <dd>{money(actual.revenue)}</dd>
            <dt>{t('job.spent')}</dt>
            <dd>{hours(card.spentMilli)}</dd>
            {card.unplannedMilli > 0 && (
              <>
                <dt>{t('job.spent.unplanned')}</dt>
                <dd>{hours(card.unplannedMilli)}</dd>
              </>
            )}
            {perHour && (
              <>
                <dt className="font-semibold">{t('job.perHour.revenue')}</dt>
                <dd className="font-semibold">{money(perHour.revenue)}</dd>
                <dt className="font-semibold">{t('job.perHour.profit')}</dt>
                <dd className="font-semibold">{money(perHour.profit)}</dd>
              </>
            )}
          </dl>
          <Missing card={card} ids={card.itemIdsMissingTime} text={t('job.missingTime')} />
          {!perHour && card.itemIdsMissingTime.length === 0 && <Remark>{t('job.noHours')}</Remark>}
          <Missing card={card} ids={card.itemIdsMissingCost} text={t('margin.missing')} />
          {card.hasForeignCosts && <Remark>{t('job.foreign')}</Remark>}
        </>
      )}
      {isCompleted && (
        <div className="mt-3 border-t border-amber-300 pt-3 [&>p]:mb-0">
          {card.basis === 'complete' ? (
            <CalibrationNote />
          ) : (
            <p className="text-xs">{t(`calibration.not.${card.basis}`)}</p>
          )}
        </div>
      )}
    </section>
  );
}

function Row({ label, cells }: { label: string; cells: string[] }) {
  return (
    <tr role="row">
      <th
        role="rowheader"
        scope="row"
        className="py-1.5 text-left align-top font-medium max-sm:pb-0"
      >
        {label}
      </th>
      {cells.map((cell, index) => (
        <td role="cell" key={index} className={CELL}>
          {cell}
        </td>
      ))}
    </tr>
  );
}

const Remark = ({ children }: { children: ReactNode }) => (
  <div className="mt-3 border-t border-amber-300 pt-3 font-medium">{children}</div>
);

function Missing({ card, ids, text }: { card: Scorecard; ids: string[]; text: string }) {
  const { t } = useI18n();
  if (ids.length === 0) return null;
  const titles = new Map(card.lines.map(({ itemId, title }) => [itemId, title.trim()]));
  return (
    <Remark>
      <p>{text}</p>
      <ul className="mt-1 list-disc pl-5 font-normal">
        {ids.map((id) => (
          <li key={id} className="wrap-anywhere">
            {titles.get(id) || t('margin.untitledItem')}
          </li>
        ))}
      </ul>
    </Remark>
  );
}
