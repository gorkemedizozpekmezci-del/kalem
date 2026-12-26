import { useMemo, useState, type CSSProperties } from 'react';
import { formatQuoteNumber } from '../../domain/numbering';
import {
  chartRange,
  overlapsOf,
  projectCalendar,
  weekEnd,
  weekRuns,
  weekStart,
  type ChartRange,
  type Overlap,
  type Project,
  type WeekRun,
} from '../../domain/project-calendar';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { quoteHref } from '../../ui/route';
import { Card } from './Card';

const BARS: Record<Project['kind'], string> = {
  approved: 'bg-emerald-600',
  pending: 'border-2 border-dashed border-sky-700 bg-sky-50',
};
const LABELS = { approved: 'status.approved', pending: 'overview.pending' } as const;
const KINDS = ['approved', 'pending'] as const;

/** Approved and pending projects over time, and what would coincide if one more was approved. */
export function ProjectCalendar({ quotes, today }: { quotes: Quote[]; today: string }) {
  const { t, formatDate } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { projects, undated } = useMemo(() => projectCalendar(quotes, today), [quotes, today]);
  const range = chartRange(projects, today);
  const selected = projects.find(
    ({ quote, kind }) => quote.id === selectedId && kind === 'pending',
  );
  const overlaps = selected ? overlapsOf(selected, projects, today) : [];
  const weeks = [...new Set(overlaps.flatMap((overlap) => overlap.weeks))].sort((a, b) => a - b);
  const hasPending = projects.some(({ kind }) => kind === 'pending');

  return (
    <Card title={t('projects.title')} note={t('projects.note')}>
      {range === null ? (
        <p className="text-sm text-stone-700">{t('projects.empty')}</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-700">
            {KINDS.map((kind) => (
              <li key={kind} className="flex items-center gap-2">
                <span aria-hidden="true" className={`h-3 w-7 rounded-sm ${BARS[kind]}`} />
                {t(LABELS[kind])}
              </li>
            ))}
            {weeks.length > 0 && (
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className={`h-3 w-7 ${OVERLAP}`} />
                {t('projects.overlapping')}
              </li>
            )}
          </ul>
          {hasPending && <p className="mt-2 text-sm">{t('projects.choose')}</p>}
          <div className="mt-3 text-sm">
            <Months range={range} />
            <ul className="divide-y divide-stone-100 border-t border-stone-200">
              {projects.map((project) => (
                <ProjectRow
                  key={project.quote.id}
                  project={project}
                  range={range}
                  overlapping={weekRuns(weeks)}
                  isSelected={project === selected}
                  onSelect={() => {
                    setSelectedId(project === selected ? null : project.quote.id);
                  }}
                />
              ))}
            </ul>
          </div>
          {range.isCut && (
            <p className="mt-2 text-sm text-stone-600">
              {t('projects.cut', { date: formatDate(weekEnd(range.last)) })}
            </p>
          )}
          <div role="status">
            {selected && <Overlaps selected={selected} overlaps={overlaps} />}
          </div>
        </>
      )}
      {undated.length > 0 && (
        <div className="mt-4 text-sm">
          <h3 className="font-semibold">{t('projects.undated')}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {undated.map((quote) => (
              <li key={quote.id} className="wrap-anywhere">
                <QuoteLink quote={quote} /> ({formatQuoteNumber(quote)})
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

const OVERLAP = 'bg-amber-200 border-x border-amber-500';

function QuoteLink({ quote }: { quote: Quote }) {
  const { t } = useI18n();
  return (
    <a href={quoteHref(quote.id)} className="font-medium text-brand underline underline-offset-2">
      {quote.title || t('quotes.untitled')}
    </a>
  );
}

/** Where weeks are in the chart. Parts outside of it are cut off. */
function place({ first, last }: WeekRun, range: ChartRange): CSSProperties | null {
  const [from, to] = [Math.max(first, range.first), Math.min(last, range.last)];
  const total = range.last - range.first + 1;
  return from > to
    ? null
    : {
        left: `${((from - range.first) / total) * 100}%`,
        width: `${((to - from + 1) / total) * 100}%`,
      };
}

/** Label and chart side by side, or one above the other on phones. */
const ROW =
  'grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-center';

function Months({ range }: { range: ChartRange }) {
  const { language } = useI18n();
  const months = useMemo(() => {
    const format = new Intl.DateTimeFormat(language, { month: 'short', timeZone: 'UTC' });
    const starts: { week: number; label: string }[] = [];
    for (let week = range.first; week <= range.last; week++) {
      const label = format.format(new Date(`${weekStart(week)}T00:00:00Z`));
      if (label !== starts.at(-1)?.label) starts.push({ week, label });
    }
    return starts;
  }, [language, range.first, range.last]);
  return (
    // The rows say their dates in words.
    <div aria-hidden="true" className={`${ROW} pb-1 text-xs text-stone-600`}>
      <span className="max-md:hidden" />
      <div className="relative h-4 overflow-hidden">
        {months.map(({ week, label }, index) => (
          <span
            key={week}
            className={`absolute border-l border-stone-300 pl-1 ${months.length > 6 && index % 2 === 1 ? 'max-sm:hidden' : ''}`}
            style={{ left: place({ first: week, last: week }, range)?.left }}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

interface ProjectRowProps {
  project: Project;
  range: ChartRange;
  overlapping: WeekRun[];
  isSelected: boolean;
  onSelect: () => void;
}

function ProjectRow({ project, range, overlapping, isSelected, onSelect }: ProjectRowProps) {
  const { t, formatDate } = useI18n();
  const { quote, kind, startDate, endDate } = project;
  const title = quote.title || t('quotes.untitled');
  const runs = weekRuns([...project.weeks.keys()].sort((a, b) => a - b));
  return (
    <li className={`${ROW} py-2.5 ${isSelected ? 'bg-brand-tint' : ''}`}>
      <div className="min-w-0 wrap-anywhere md:pl-2">
        {kind === 'pending' ? (
          <button
            type="button"
            aria-pressed={isSelected}
            className="min-h-6 text-left font-medium text-brand underline decoration-dashed underline-offset-2 aria-pressed:decoration-solid aria-pressed:decoration-2"
            onClick={onSelect}
          >
            {title}
          </button>
        ) : (
          <QuoteLink quote={quote} />
        )}
        <p className="text-xs text-stone-600">
          {t(LABELS[kind])} · {formatDate(startDate)} – {formatDate(endDate)}
        </p>
      </div>
      <div aria-hidden="true" className="relative h-6">
        {overlapping.map((run) => (
          <div
            key={run.first}
            className={`absolute -inset-y-2 ${OVERLAP}`}
            style={place(run, range) ?? { display: 'none' }}
          />
        ))}
        {runs.map((run) => (
          <div
            key={run.first}
            className={`absolute inset-y-1 min-w-1.5 rounded-sm ${BARS[kind]}`}
            style={place(run, range) ?? { display: 'none' }}
          />
        ))}
      </div>
    </li>
  );
}

function Overlaps({ selected, overlaps }: { selected: Project; overlaps: Overlap[] }) {
  const { t, formatDate } = useI18n();
  const title = selected.quote.title || t('quotes.untitled');
  if (overlaps.length === 0) {
    return (
      <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2.5 text-sm text-emerald-950">
        {t('projects.free', { title })}
      </p>
    );
  }
  return (
    <div className="mt-3 rounded-md bg-amber-100 px-3 py-2.5 text-sm text-amber-950">
      <p className="font-medium wrap-anywhere">{t('projects.overlaps', { title })}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {overlaps.map(({ project, weeks }) => (
          <li key={project.quote.id} className="wrap-anywhere">
            {t('projects.overlap', {
              title: project.quote.title || t('quotes.untitled'),
              count: weeks.length,
              dates: weekRuns(weeks)
                .map(
                  ({ first, last }) =>
                    `${formatDate(weekStart(first))} – ${formatDate(weekEnd(last))}`,
                )
                .join(', '),
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}
