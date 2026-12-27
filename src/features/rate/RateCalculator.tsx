/** INTERNAL. Only rendered, and so only calculated, while costs are shown. */
import { useState } from 'react';
import {
  computeHourlyRate,
  defaultRateInputs,
  rateInputsSchema,
  type HourlyRate,
  type RateInputs,
  type RateIssue,
} from '../../domain/hourly-rate';
import { FULL_RATE_BPS, currencySchema, LIMITS, maxUnitAmount } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { NumberField, SelectField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { clearNotice, runAction, showNotice } from '../../ui/notice';
import { useSaved } from '../job/useSaved';
import { CatalogDialog } from '../library/EntryDialogs';
import { sortCatalog } from '../library/sort';
import { useWorkspace, workspace } from '../workspace';

const WEEKDAYS = ['1', '2', '3', '4', '5', '6', '7'] as const;

export function RateCalculator() {
  const { t } = useI18n();
  const settings = useWorkspace((state) => state.settings);
  // Always what is stored, which the settings or another tab can change at any time.
  const [stored, save] = useSaved(
    settings.hourlyRate ?? defaultRateInputs(settings.profile),
    (hourlyRate) => workspace.updateSettings({ hourlyRate }),
  );
  const [workdayMilli, saveWorkday] = useSaved(settings.workdayMilli, (next) =>
    workspace.updateSettings({ workdayMilli: next }),
  );
  const [rejected, setRejected] = useState<RateInputs | null>(null);
  const inputs = rejected ?? stored;
  const { currency } = inputs;

  /** What cannot be calculated with is explained, but not kept. */
  const update = (patch: Partial<RateInputs>) => {
    const next = { ...inputs, ...patch };
    const isValid = rateInputsSchema.safeParse(next).success;
    setRejected(isValid ? null : next);
    if (isValid) save(next);
  };
  const result = computeHourlyRate(inputs, workdayMilli);

  return (
    <div className="mt-4 grid items-start gap-6 lg:grid-cols-2">
      <section className="min-w-0 rounded-lg border border-stone-200 bg-white p-4 text-sm sm:p-5">
        <h2 className="text-base font-semibold">{t('rate.inputs')}</h2>
        <p className="mt-0.5 text-stone-600">{t('rate.private')}</p>
        <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
          <SelectField
            className="sm:col-span-2 sm:w-1/2 sm:pr-1.5"
            label={t('editor.currency')}
            value={currency}
            options={currencySchema.options.map((code) => [code, code])}
            onChange={(next) => {
              update({ currency: next });
            }}
          />
          <NumberField
            label={t('rate.monthlyNet', { currency })}
            hint={t('rate.monthlyNet.hint')}
            digits={2}
            minDigits={2}
            max={LIMITS.unitAmount}
            value={inputs.monthlyNet}
            onChange={(monthlyNet) => {
              update({ monthlyNet });
            }}
          />
          <NumberField
            label={t('rate.monthlyCosts', { currency })}
            hint={t('rate.monthlyCosts.hint')}
            digits={2}
            minDigits={2}
            max={LIMITS.unitAmount}
            value={inputs.monthlyCosts}
            onChange={(monthlyCosts) => {
              update({ monthlyCosts });
            }}
          />
          <NumberField
            label={t('rate.tax')}
            hint={t('rate.tax.hint')}
            digits={2}
            max={FULL_RATE_BPS}
            value={inputs.taxRateBps}
            onChange={(taxRateBps) => {
              update({ taxRateBps });
            }}
          />
          <NumberField
            label={t('rate.billable')}
            hint={t('rate.billable.hint')}
            digits={2}
            max={FULL_RATE_BPS}
            value={inputs.billableRateBps}
            onChange={(billableRateBps) => {
              update({ billableRateBps });
            }}
          />
          <SelectField
            label={t('rate.workdays')}
            value={WEEKDAYS[inputs.workdaysPerWeek - 1] ?? '5'}
            options={WEEKDAYS.map((days) => [days, days])}
            onChange={(days) => {
              update({ workdaysPerWeek: Number(days) });
            }}
          />
          <NumberField
            label={t('rate.daysOff')}
            digits={0}
            max={365}
            value={inputs.daysOffPerYear}
            onChange={(daysOffPerYear) => {
              update({ daysOffPerYear });
            }}
          />
          <NumberField
            label={t('settings.workday')}
            digits={3}
            min={1_000}
            max={24_000}
            value={workdayMilli}
            onChange={saveWorkday}
          />
          <NumberField
            label={t('rate.margin')}
            digits={2}
            max={FULL_RATE_BPS}
            value={inputs.marginBps}
            onChange={(marginBps) => {
              update({ marginBps });
            }}
          />
        </div>
      </section>
      <Result inputs={inputs} result={result} />
    </div>
  );
}

interface ResultProps {
  inputs: RateInputs;
  result: HourlyRate | { issues: RateIssue[] };
}

function Result({ inputs: { currency }, result }: ResultProps) {
  const { t, formatMoney, formatQuantity } = useI18n();
  return (
    <section className="min-w-0 rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 p-4 text-sm text-amber-950 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Icon name="lock" />
        {t('rate.result')}
      </h2>
      <div role="status" className="mt-2">
        {'issues' in result ? (
          <ul className="space-y-1">
            {result.issues.map((issue) => (
              <li key={issue} className="flex items-start gap-2">
                <Icon name="alert" className="mt-0.5 text-amber-700" />
                {t(`rate.issue.${issue}`)}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <dl className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1.5 [&>dd]:text-right [&>dd]:tabular-nums">
              <dt>{t('rate.base')}</dt>
              <dd className="font-semibold">{formatMoney(result.base, currency)}</dd>
              <dt className="font-semibold">{t('rate.sale')}</dt>
              <dd className="text-xl font-semibold">{formatMoney(result.sale, currency)}</dd>
            </dl>
            <p className="mt-2">
              {t('rate.year', {
                days: result.workdays,
                hours: formatQuantity(result.billableMilli, 'hour'),
              })}
            </p>
          </>
        )}
      </div>
      <p className="mt-2 text-xs">{t('rate.formula')}</p>
      {!('issues' in result) && <ToCatalog rate={result} currency={currency} />}
    </section>
  );
}

function ToCatalog({ rate, currency }: { rate: HourlyRate; currency: RateInputs['currency'] }) {
  const { t, language } = useI18n();
  const catalog = useWorkspace((state) => state.catalog);
  const [isAdding, setIsAdding] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const values = { unitPrice: rate.sale, unitCost: rate.base };
  // Only where the rate means the same: an hour, in this currency, within the limits of a line.
  const items = sortCatalog(catalog, language).filter(
    (item) =>
      item.unit === 'hour' &&
      item.currency === currency &&
      rate.sale <= maxUnitAmount(item.quantityMilli),
  );
  const chosen = items.find(({ id }) => id === chosenId) ?? items[0];

  return (
    <div className="mt-3 border-t border-amber-300 pt-3">
      <h3 className="font-semibold">{t('rate.toCatalog')}</h3>
      <p>{t('rate.toCatalog.hint')}</p>
      {chosen && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <SelectField
            className="flex-1 basis-48"
            label={t('rate.existing', { currency })}
            value={chosen.id}
            options={items.map(({ id, title }) => [id, title])}
            onChange={setChosenId}
          />
          <Button
            onClick={() => {
              const before = chosen;
              runAction(
                t,
                () => workspace.saveCatalogItem({ ...before, ...values }, before.id),
                () => {
                  showNotice('success', t('rate.applied', { name: before.title }), {
                    label: t('common.undo'),
                    run: () => {
                      clearNotice();
                      runAction(t, () => workspace.saveCatalogItem(before, before.id));
                    },
                  });
                },
              );
            }}
          >
            {t('rate.apply')}
          </Button>
        </div>
      )}
      <Button
        icon="plus"
        className="mt-2"
        onClick={() => {
          setIsAdding(true);
        }}
      >
        {t('rate.new')}
      </Button>
      {isAdding && (
        <CatalogDialog
          item={null}
          initial={{ ...values, title: t('rate.new.title'), unit: 'hour', currency }}
          onClose={() => {
            setIsAdding(false);
          }}
        />
      )}
    </div>
  );
}
