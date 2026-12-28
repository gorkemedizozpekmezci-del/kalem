import { useMemo, useState } from 'react';
import { toCsv, type Cell, type CsvFormat } from '../../domain/csv';
import { toLocalIsoDate } from '../../domain/dates';
import { ledgerReport, profitReport, quoteReport, reportYears } from '../../domain/reports';
import type { Outcome, Period } from '../../domain/statistics';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { downloadFile } from '../../ui/download';
import { SelectField } from '../../ui/fields';
import { showNotice } from '../../ui/notice';
import { RadioCard } from '../../ui/RadioCard';
import { OUTCOME_ORDER, OUTCOMES } from '../overview/figures';
import { usePrivacy } from '../privacy';
import { useListView } from '../quotes/list-view';
import { useWorkspace } from '../workspace';
import { ledgerTable, profitTable, quoteTable } from './tables';

const REPORTS = ['quotes', 'ledger', 'profit'] as const;
type Report = (typeof REPORTS)[number];
const FORMATS = ['excelTr', 'international'] as const satisfies CsvFormat[];
const ALL = 'all';

interface ReportDialogProps {
  /** What the overview is showing. */
  initialPeriod?: Period;
  /** INTERNAL reports are only shown while costs are. */
  initialReport?: Report;
  onClose: () => void;
}

/** Everything is computed for the chosen report only, so nothing about costs while they are hidden. */
export function ReportDialog({
  initialPeriod = null,
  initialReport = 'quotes',
  onClose,
}: ReportDialogProps) {
  const i18n = useI18n();
  const { t, language } = i18n;
  const quotes = useWorkspace((state) => state.quotes);
  const jobs = useWorkspace((state) => state.jobs);
  const workdayMilli = useWorkspace((state) => state.settings.workdayMilli);
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const [chosen, setChosen] = useState<Report>(initialReport);
  const [chosenPeriod, setPeriod] = useState(initialPeriod);
  const [outcome, setOutcome] = useState<Outcome | null>(() => {
    const { filter } = useListView.getState();
    if (filter === 'all') return null;
    return filter === 'sent' ? 'pending' : filter;
  });
  const [format, setFormat] = useState<CsvFormat>(language === 'tr' ? 'excelTr' : 'international');

  const report = chosen === 'profit' && isMarginHidden ? 'quotes' : chosen;
  const years = useMemo(() => reportYears(quotes, jobs), [quotes, jobs]);
  const period = chosenPeriod !== null && years.includes(chosenPeriod) ? chosenPeriod : null;
  const today = toLocalIsoDate(new Date());
  const table = useMemo((): Cell[][] => {
    switch (report) {
      case 'quotes':
        return quoteTable(quoteReport(quotes, { period, outcome, today }), i18n);
      case 'ledger':
        return ledgerTable(ledgerReport(quotes, jobs, { period, today }), i18n);
      case 'profit':
        return profitTable(profitReport(quotes, jobs, { period, workdayMilli }), i18n);
    }
  }, [report, quotes, jobs, period, outcome, today, workdayMilli, i18n]);
  const count = table.length - 1;

  const download = () => {
    const file = `${t(`report.${report}.file`)}-${period ?? t('report.allYears.file')}.csv`;
    downloadFile(file, toCsv(table, format), 'text/csv;charset=utf-8');
    showNotice('success', t('report.done', { file }));
    onClose();
  };

  return (
    <Dialog
      title={t('report.open')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button icon="backup" variant="primary" disabled={count === 0} onClick={download}>
            {t('export.download')}
          </Button>
        </>
      }
    >
      <fieldset>
        <legend className="mb-2 font-medium text-stone-900">{t('report.which')}</legend>
        <div className="grid gap-2">
          {REPORTS.filter((option) => option !== 'profit' || !isMarginHidden).map((option) => (
            <RadioCard
              key={option}
              name="report"
              title={t(`report.${option}`)}
              hint={t(`report.${option}.hint`)}
              checked={option === report}
              onSelect={() => {
                setChosen(option);
              }}
            />
          ))}
        </div>
      </fieldset>
      {report === 'profit' && (
        <p
          role="alert"
          className="mt-3 rounded-md bg-amber-100 px-3 py-2.5 font-semibold text-amber-950"
        >
          {t('export.warning')}
        </p>
      )}
      <div className="mt-4 grid items-start gap-3 sm:grid-cols-2">
        <SelectField
          label={t(report === 'ledger' ? 'report.paidYear' : 'overview.period')}
          value={period ?? ALL}
          options={[[ALL, t('quotes.filter.all')], ...years.map((year) => [year, year] as const)]}
          onChange={(value) => {
            setPeriod(value === ALL ? null : value);
          }}
        />
        {report === 'quotes' && (
          <SelectField
            label={t('quotes.column.status')}
            value={outcome ?? ALL}
            options={[
              [ALL, t('quotes.filter.all')],
              ...OUTCOME_ORDER.map((option) => [option, t(OUTCOMES[option])] as const),
            ]}
            onChange={(value) => {
              setOutcome(value === ALL ? null : value);
            }}
          />
        )}
      </div>
      <fieldset className="mt-4">
        <legend className="mb-2 font-medium text-stone-900">{t('report.format')}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {FORMATS.map((option) => (
            <RadioCard
              key={option}
              name="format"
              title={t(`report.format.${option}`)}
              hint={t(`report.format.${option}.hint`)}
              checked={option === format}
              onSelect={() => {
                setFormat(option);
              }}
            />
          ))}
        </div>
      </fieldset>
      <p role="status" className="mt-4 text-stone-900">
        {count === 0 ? t('report.empty') : t('report.rows', { count })}
      </p>
    </Dialog>
  );
}
