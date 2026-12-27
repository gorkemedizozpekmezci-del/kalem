import { useMemo, useRef, useState } from 'react';
import { toLocalIsoDate } from '../../domain/dates';
import type { Job, UnplannedWork } from '../../domain/job';
import { agreedRevision, groupFamilies, type QuoteFamily } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { LIMITS, MAX_LINE_AMOUNT, type Currency } from '../../domain/quote';
import { computeScorecard, type ScoredLine } from '../../domain/scorecard';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { CheckboxField, DateField, DecimalField, TextField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { clearNotice, runAction, showNotice } from '../../ui/notice';
import { LIST_HREF, navigate, quoteHref } from '../../ui/route';
import { usePageTitle } from '../../ui/usePageTitle';
import { usePrivacy } from '../privacy';
import { useWorkspace, workspace } from '../workspace';
import { ScorecardPanel } from './ScorecardPanel';
import { useSaved } from './useSaved';

/** INTERNAL. While costs are hidden, nothing of it is on the page or calculated. */
export function JobPage({ number }: { number: string }) {
  const { t } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  usePageTitle(t('job.title'));
  return (
    <>
      <Button
        icon="arrowLeft"
        variant="quiet"
        className="mb-2 -ml-3"
        onClick={() => {
          navigate(LIST_HREF);
        }}
      >
        {t('detail.back')}
      </Button>
      <h1 tabIndex={-1} className="text-2xl font-semibold">
        {t('job.title')}
      </h1>
      {isMarginHidden ? (
        <p className="mt-4 text-stone-700">{t('job.hidden')}</p>
      ) : (
        <JobOf key={number} number={number} />
      )}
    </>
  );
}

function JobOf({ number }: { number: string }) {
  const { t } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const job = useWorkspace((state) => state.jobs.find(({ id }) => id === number)) ?? null;
  const workdayMilli = useWorkspace((state) => state.settings.workdayMilli);
  const family = useMemo(
    () => groupFamilies(quotes).find((candidate) => candidate.number === number),
    [quotes, number],
  );
  const card = useMemo(
    () => (family ? computeScorecard(family, job, workdayMilli) : null),
    [family, job, workdayMilli],
  );
  if (!family || !card) return <p className="mt-4 text-stone-700">{t('job.notApproved')}</p>;
  return (
    <>
      <Reference family={family} />
      <div className="mt-4 grid items-start gap-6 lg:grid-cols-2">
        <div className="grid min-w-0 gap-6">
          <Actuals number={number} lines={card.lines} currency={card.currency} />
          <Unplanned number={number} entries={job?.unplanned ?? []} currency={card.currency} />
          <Completion number={number} job={job} />
        </div>
        <ScorecardPanel card={card} isCompleted={job !== null && job.completedOn !== null} />
      </div>
    </>
  );
}

function Reference({ family }: { family: QuoteFamily }) {
  const { t } = useI18n();
  const quote = agreedRevision(family);
  if (!quote) return null;
  return (
    <p className="mt-1 text-sm break-words text-stone-700">
      <a
        href={quoteHref(quote.id)}
        className="font-medium text-brand tabular-nums underline underline-offset-2"
      >
        {formatQuoteNumber(quote)}
      </a>{' '}
      · {quote.title || t('quotes.untitled')} ·{' '}
      {quote.client.company || quote.client.name || t('quotes.noClient')}
    </p>
  );
}

const PANEL = 'min-w-0 rounded-lg border border-stone-200 bg-white p-4 text-sm sm:p-5';

interface MoneyProps {
  label: 'job.extraCost' | 'job.cost';
  value: UnplannedWork['cost'];
  currency: Currency;
  onChange: (value: UnplannedWork['cost']) => void;
}

/** An amount stays in the currency it was noted in until it is cleared. */
function MoneyField({ label, value, currency: usual, onChange }: MoneyProps) {
  const { t } = useI18n();
  const currency = value?.currency ?? usual;
  return (
    <DecimalField
      label={t(label, { currency })}
      digits={2}
      minDigits={2}
      max={MAX_LINE_AMOUNT}
      value={value && value.amount}
      onChange={(amount) => {
        onChange(amount === null ? null : { amount, currency });
      }}
    />
  );
}

interface TimeProps {
  value: UnplannedWork['time'];
  /** Of the line. What was noted before keeps its own. */
  unit: 'hour' | 'day';
  onChange: (value: UnplannedWork['time']) => void;
}

function TimeField({ value, unit: usual, onChange }: TimeProps) {
  const { t } = useI18n();
  const unit = value?.unit ?? usual;
  return (
    <DecimalField
      label={t(unit === 'hour' ? 'job.time.hour' : 'job.time.day')}
      digits={3}
      max={LIMITS.quantityMilli}
      value={value && value.quantityMilli}
      onChange={(quantityMilli) => {
        onChange(quantityMilli === null ? null : { quantityMilli, unit });
      }}
    />
  );
}

interface ActualsProps {
  number: string;
  lines: readonly ScoredLine[];
  currency: Currency;
}

function Actuals({ number, lines, currency }: ActualsProps) {
  const { t } = useI18n();
  return (
    <section className={PANEL}>
      <h2 className="text-base font-semibold">{t('job.actuals')}</h2>
      <p className="mt-0.5 text-stone-600">{t('job.actuals.note')}</p>
      <ul className="mt-2 divide-y divide-stone-200">
        {lines.map((line) => (
          <ActualRow key={line.itemId} number={number} line={line} currency={currency} />
        ))}
      </ul>
    </section>
  );
}

function ActualRow({ number, line, currency }: Omit<ActualsProps, 'lines'> & { line: ScoredLine }) {
  const { t, formatQuantity } = useI18n();
  const [time, setTime] = useSaved(line.time, (value) =>
    workspace.setActual(number, line.itemId, { time: value }),
  );
  const [extraCost, setExtraCost] = useSaved(line.extraCost, (value) =>
    workspace.setActual(number, line.itemId, { extraCost: value }),
  );
  let about = t('job.fixed');
  if (!line.isAgreed) about = t('job.notAgreed');
  else if (line.unit !== 'fixed') {
    about = t('job.estimated', { quantity: formatQuantity(line.quantityMilli, line.unit) });
  }
  return (
    <li className="py-3">
      <fieldset className="min-w-0">
        <legend className="font-semibold wrap-anywhere">
          {line.title.trim() || t('margin.untitledItem')}
        </legend>
        <p className="text-stone-600">{about}</p>
        <div className="mt-2 grid items-start gap-3 min-[26rem]:grid-cols-2">
          <TimeField
            value={time}
            unit={line.unit === 'fixed' ? 'hour' : line.unit}
            onChange={setTime}
          />
          <MoneyField
            label="job.extraCost"
            value={extraCost}
            currency={currency}
            onChange={setExtraCost}
          />
        </div>
      </fieldset>
    </li>
  );
}

const MAX_UNPLANNED = 100;

interface UnplannedProps {
  number: string;
  entries: readonly UnplannedWork[];
  currency: Currency;
}

function Unplanned({ number, entries, currency }: UnplannedProps) {
  const { t } = useI18n();
  const [addedId, setAddedId] = useState<string | null>(null);
  const addRef = useRef<HTMLDivElement>(null);

  const remove = (entry: UnplannedWork) => {
    runAction(
      t,
      () => workspace.removeUnplanned(number, entry.id),
      () => {
        showNotice('success', t('job.unplanned.removed'), {
          label: t('common.undo'),
          run: () => {
            clearNotice();
            runAction(t, () => workspace.putUnplanned(number, entry));
          },
        });
        // The button that was clicked is gone, and the focus would be with it.
        addRef.current?.querySelector('button')?.focus();
      },
    );
  };

  return (
    <section className={PANEL}>
      <h2 className="text-base font-semibold">{t('job.unplanned')}</h2>
      <p className="mt-0.5 text-stone-600">{t('job.unplanned.note')}</p>
      {entries.length > 0 && (
        <ul className="mt-2 divide-y divide-stone-200">
          {entries.map((entry, index) => (
            <UnplannedRow
              key={entry.id}
              number={number}
              entry={entry}
              position={index + 1}
              currency={currency}
              autoFocus={entry.id === addedId}
              onRemove={() => {
                remove(entry);
              }}
            />
          ))}
        </ul>
      )}
      <div ref={addRef} className="mt-3">
        <Button
          icon="plus"
          disabled={entries.length >= MAX_UNPLANNED}
          onClick={() => {
            const id = crypto.randomUUID();
            setAddedId(id);
            runAction(t, () =>
              workspace.putUnplanned(number, { id, label: '', time: null, cost: null }),
            );
          }}
        >
          {t('job.unplanned.add')}
        </Button>
      </div>
    </section>
  );
}

interface UnplannedRowProps extends Omit<UnplannedProps, 'entries'> {
  entry: UnplannedWork;
  /** 1-based, to name an entry without a label. */
  position: number;
  autoFocus: boolean;
  onRemove: () => void;
}

function UnplannedRow({
  number,
  entry: stored,
  position,
  currency,
  autoFocus,
  onRemove,
}: UnplannedRowProps) {
  const { t } = useI18n();
  const [entry, setEntry] = useSaved(stored, (value) => workspace.putUnplanned(number, value));
  const name = stored.label.trim() || t('job.unplanned.name', { position });
  return (
    <li className="py-3">
      <fieldset className="min-w-0">
        <legend className="sr-only">{name}</legend>
        <div className="flex items-end gap-2">
          <TextField
            className="flex-1"
            label={t('job.unplanned.label')}
            value={entry.label}
            autoFocus={autoFocus}
            onChange={(label) => {
              setEntry({ ...entry, label });
            }}
          />
          <Button
            icon="trash"
            variant="quietDanger"
            className="px-2!"
            aria-label={t('job.unplanned.remove', { name })}
            title={t('job.unplanned.remove', { name })}
            onClick={onRemove}
          />
        </div>
        <div className="mt-2 grid items-start gap-3 min-[26rem]:grid-cols-2">
          <TimeField
            value={entry.time}
            unit="hour"
            onChange={(time) => {
              setEntry({ ...entry, time });
            }}
          />
          <MoneyField
            label="job.cost"
            value={entry.cost}
            currency={currency}
            onChange={(cost) => {
              setEntry({ ...entry, cost });
            }}
          />
        </div>
      </fieldset>
    </li>
  );
}

function Completion({ number, job }: { number: string; job: Job | null }) {
  const { t } = useI18n();
  const [completedOn, setCompletedOn] = useSaved(job?.completedOn ?? null, (date) =>
    workspace.setCompleted(number, date),
  );
  return (
    <section className={PANEL}>
      <h2 className="sr-only">{t('job.completed')}</h2>
      <CheckboxField
        label={t('job.completed')}
        hint={t('job.completed.hint')}
        checked={completedOn !== null}
        onChange={(isCompleted) => {
          setCompletedOn(isCompleted ? toLocalIsoDate(new Date()) : null);
        }}
      />
      {completedOn !== null && (
        <DateField
          className="mt-3 max-w-48"
          label={t('job.completedOn')}
          value={completedOn}
          onChange={(date) => {
            if (date !== null) setCompletedOn(date);
          }}
        />
      )}
      <p className="mt-3 flex items-start gap-1.5 text-xs text-amber-950">
        <Icon name="lock" className="size-3.5" />
        {t('job.private')}
      </p>
    </section>
  );
}
