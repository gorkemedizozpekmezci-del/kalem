import { useMemo, useState } from 'react';
import { toLocalIsoDate } from '../../domain/dates';
import { dueFollowUps } from '../../domain/follow-up';
import { formatQuoteNumber } from '../../domain/numbering';
import { computeReceivables } from '../../domain/payments';
import {
  computeApprovedProfit,
  computeOverview,
  periodsOf,
  type Period,
} from '../../domain/statistics';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { SelectField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { jobHref, LIST_HREF, quoteHref } from '../../ui/route';
import { usePageTitle } from '../../ui/usePageTitle';
import { CostBar, CostLabel, ProfitLabel } from '../CostBar';
import { FollowUpDialog } from '../follow-up/FollowUpDialog';
import { useFollowUpText } from '../follow-up/useFollowUpText';
import { calibrationText, useCalibration } from '../job/CalibrationNote';
import { usePrivacy } from '../privacy';
import { ReportDialog } from '../reports/ReportDialog';
import { useWorkspace } from '../workspace';
import { Card } from './Card';
import { Amounts, Counts, Receivables } from './figures';
import { ProjectCalendar } from './ProjectCalendar';

const ALL = '';

export function OverviewPage() {
  const { t } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const [chosen, setChosen] = useState<Period>(null);
  const [isReporting, setIsReporting] = useState(false);
  const today = toLocalIsoDate(new Date());
  const years = useMemo(() => periodsOf(quotes), [quotes]);
  // The quotes of a chosen year may have been deleted in the meantime.
  const period = chosen !== null && years.includes(chosen) ? chosen : null;
  const overview = useMemo(
    () => computeOverview(quotes, { period, today }),
    [quotes, period, today],
  );
  usePageTitle(t('overview.title'));

  const heading = (
    <h1 tabIndex={-1} className="text-2xl font-semibold">
      {t('overview.title')}
    </h1>
  );
  if (quotes.length === 0) {
    return (
      <>
        {heading}
        <p className="mt-4 text-stone-700">{t('overview.empty')}</p>
        <a
          href={LIST_HREF}
          className="mt-3 inline-block font-medium text-brand underline underline-offset-2"
        >
          {t('quotes.title')}
        </a>
      </>
    );
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {heading}
        <Button
          icon="backup"
          onClick={() => {
            setIsReporting(true);
          }}
        >
          {t('report.open')}
        </Button>
      </div>
      {isReporting && (
        <ReportDialog
          initialPeriod={period}
          onClose={() => {
            setIsReporting(false);
          }}
        />
      )}
      <div className="mt-4 space-y-4">
        <FollowUps quotes={quotes} today={today} />
        <ProjectCalendar quotes={quotes} today={today} />
        <SelectField
          className="max-w-48"
          label={t('overview.period')}
          value={period ?? ALL}
          options={[[ALL, t('quotes.filter.all')], ...years.map((year) => [year, year] as const)]}
          onChange={(value) => {
            setChosen(value === ALL ? null : value);
          }}
        />
        <Counts overview={overview} />
        <Amounts
          overview={overview}
          title={t('overview.amounts')}
          empty={t('overview.amounts.empty')}
        />
        <Payments quotes={quotes} period={period} />
        {!isMarginHidden && <ApprovedProfit quotes={quotes} period={period} />}
        {!isMarginHidden && <EstimateQuality />}
      </div>
    </>
  );
}

/** Shared knowledge with the client, so it stays when costs are hidden. */
function Payments({ quotes, period }: { quotes: Quote[]; period: Period }) {
  const { t } = useI18n();
  const jobs = useWorkspace((state) => state.jobs);
  const receivables = useMemo(
    () => computeReceivables(quotes, jobs, period),
    [quotes, jobs, period],
  );
  return (
    <Card title={t('overview.payments')} note={t('overview.payments.note')}>
      <Receivables receivables={receivables} empty={t('overview.payments.empty')} />
    </Card>
  );
}

function FollowUps({ quotes, today }: { quotes: Quote[]; today: string }) {
  const { t } = useI18n();
  const describe = useFollowUpText();
  const due = useMemo(() => dueFollowUps(quotes, today), [quotes, today]);
  const [asking, setAsking] = useState<Quote | null>(null);
  return (
    <Card title={t('overview.followUps')} note={t('overview.followUps.note')}>
      {due.length === 0 ? (
        <p className="text-sm text-stone-700">{t('overview.followUps.empty')}</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {due.map(({ quote, followUp }) => {
            const title = quote.title || t('quotes.untitled');
            return (
              <li key={quote.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <span className="min-w-0 flex-1 basis-60 break-words">
                  <a
                    href={quoteHref(quote.id)}
                    className="font-medium text-brand underline underline-offset-2"
                  >
                    {title}
                  </a>
                  <span className="mt-0.5 block text-xs text-stone-600">
                    {formatQuoteNumber(quote)} ·{' '}
                    {quote.client.company || quote.client.name || t('quotes.noClient')}
                  </span>
                </span>
                <span className="tabular-nums">{describe(followUp)}</span>
                <Button
                  aria-label={t('followUp.open.for', { title })}
                  onClick={() => {
                    setAsking(quote);
                  }}
                >
                  {t('followUp.open')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {asking && (
        <FollowUpDialog
          quote={asking}
          onClose={() => {
            setAsking(null);
          }}
        />
      )}
    </Card>
  );
}

/** INTERNAL. Not rendered, and so not computed either, while margins are hidden. */
function ApprovedProfit({ quotes, period }: { quotes: Quote[]; period: Period }) {
  const { t, formatMoney, formatRate } = useI18n();
  const profits = useMemo(() => computeApprovedProfit(quotes, period), [quotes, period]);
  if (profits.length === 0) return null;
  const incomplete = profits.reduce((count, profit) => count + profit.missingCosts, 0);
  return (
    <section className="rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 p-4 text-sm text-amber-950 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Icon name="lock" />
        {t('overview.profit')}
      </h2>
      <p className="mt-0.5 font-medium">{t('overview.profit.private')}</p>
      <div className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {profits.map((entry) => {
          const { currency, revenue, cost, profit, marginRatio } = entry;
          return (
            <div key={currency}>
              <h3 className="mb-1 font-semibold">{currency}</h3>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 [&>dd]:text-right [&>dd]:tabular-nums">
                <dt>{t('margin.revenue')}</dt>
                <dd>{formatMoney(revenue, currency)}</dd>
                <dt>
                  <CostLabel />
                </dt>
                <dd>{formatMoney(cost, currency)}</dd>
                <dt className="font-semibold">
                  <ProfitLabel profit={entry} />
                </dt>
                <dd className="font-semibold">{formatMoney(Math.abs(profit), currency)}</dd>
                <dt>{t('margin.ratio')}</dt>
                <dd>{marginRatio === null ? '–' : formatRate(marginRatio * 10_000)}</dd>
              </dl>
              <CostBar profit={entry} />
            </div>
          );
        })}
      </div>
      {incomplete > 0 && (
        <p className="mt-3 border-t border-amber-300 pt-3 font-medium">
          {t(incomplete === 1 ? 'overview.profit.missing.one' : 'overview.profit.missing', {
            count: incomplete,
          })}
        </p>
      )}
    </section>
  );
}

/** INTERNAL. Of all years: how well the author estimates does not start over in January. */
function EstimateQuality() {
  const i18n = useI18n();
  const { t, formatDate, formatRate } = i18n;
  const calibration = useCalibration();
  const text = calibrationText(calibration, i18n);
  if (text === null) return null;
  return (
    <section className="rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 p-4 text-sm text-amber-950 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Icon name="lock" />
        {t('calibration.title')}
      </h2>
      <p className="mt-0.5 font-medium">{text}</p>
      <ul className="mt-3 max-w-2xl divide-y divide-amber-200">
        {calibration.jobs.map(({ number, title, completedOn, bps }) => (
          <li key={number} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2">
            <a
              href={jobHref(number)}
              className="min-w-0 flex-1 basis-48 font-medium wrap-anywhere underline underline-offset-2"
            >
              {title || t('quotes.untitled')}
            </a>
            <span>{formatDate(completedOn)}</span>
            <span className="min-w-16 text-right tabular-nums">
              {bps > 0 && '+'}
              {formatRate(bps)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs">{t('calibration.note')}</p>
    </section>
  );
}
