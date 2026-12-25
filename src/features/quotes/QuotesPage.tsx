import { useMemo, useState } from 'react';
import { create } from 'zustand';
import { toLocalIsoDate } from '../../domain/dates';
import { groupFamilies, isExpired, type QuoteFamily } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { statusSchema, type QuoteStatus } from '../../domain/quote';
import { foldForSearch } from '../../domain/search';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { runAction, showNotice } from '../../ui/notice';
import { navigate, quoteHref } from '../../ui/route';
import { useWorkspace, workspace } from '../workspace';
import { NewQuoteDialog, type QuoteStart } from './NewQuoteDialog';
import { QuoteDetail } from './QuoteDetail';
import { QuoteList } from './QuoteList';

type Filter = 'all' | QuoteStatus | 'expired';
const FILTERS: Filter[] = ['all', ...statusSchema.options, 'expired'];

/** Outlives the page, so that the list looks the same after a visit to the editor. */
const useListView = create<{ filter: Filter; search: string; selectedNumber: string | null }>(
  () => ({ filter: 'all', search: '', selectedNumber: null }),
);

const select = (selectedNumber: string | null) => {
  useListView.setState({ selectedNumber });
};

function matchesFilter({ current }: QuoteFamily, filter: Filter, today: string): boolean {
  if (filter === 'all') return true;
  return filter === 'expired' ? isExpired(current, today) : current.status === filter;
}

export function QuotesPage({ onImport }: { onImport: () => void }) {
  const { t } = useI18n();
  const [isCreating, setIsCreating] = useState(false);
  const quotes = useWorkspace((state) => state.quotes);
  const families = useMemo(() => groupFamilies(quotes), [quotes]);
  const { filter, search, selectedNumber } = useListView();
  const today = toLocalIsoDate(new Date());

  const needle = foldForSearch(search.trim());
  const visible = families.filter(
    (family) =>
      matchesFilter(family, filter, today) &&
      [
        formatQuoteNumber(family.current),
        family.current.title,
        family.current.client.company,
        family.current.client.name,
      ].some((text) => foldForSearch(text).includes(needle)),
  );
  const selected = families.find((family) => family.number === selectedNumber);

  const createQuote = (start: QuoteStart) => {
    runAction(
      t,
      () =>
        'savedTemplateId' in start
          ? workspace.createFromSaved(start.savedTemplateId)
          : workspace.create(start.language, start.template),
      (quote) => {
        showNotice('success', t('notice.created', { number: quote.number }));
        useListView.setState({ filter: 'all', search: '', selectedNumber: quote.number });
        navigate(quoteHref(quote.id));
      },
    );
  };

  const openNewQuote = () => {
    setIsCreating(true);
  };
  const newQuoteDialog = isCreating && (
    <NewQuoteDialog
      onClose={() => {
        setIsCreating(false);
      }}
      onCreate={createQuote}
    />
  );

  if (families.length === 0) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <h1 tabIndex={-1} className="text-2xl font-semibold">
          {t('quotes.empty.title')}
        </h1>
        <p className="mt-2 text-slate-700">{t('quotes.empty.body')}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={openNewQuote}>
            {t('quotes.new')}
          </Button>
          <Button onClick={onImport}>{t('backup.import')}</Button>
        </div>
        {newQuoteDialog}
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <section className={selected ? 'hidden lg:block' : ''}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 tabIndex={-1} className="text-2xl font-semibold">
            {t('quotes.title')}
          </h1>
          <Button variant="primary" onClick={openNewQuote}>
            {t('quotes.new')}
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <input
            type="search"
            value={search}
            onChange={(event) => {
              useListView.setState({ search: event.target.value });
            }}
            aria-label={t('quotes.search')}
            placeholder={t('quotes.search')}
            className="min-h-9 min-w-48 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm placeholder:text-slate-500"
          />
          <select
            value={filter}
            onChange={(event) => {
              useListView.setState({ filter: event.target.value as Filter });
            }}
            aria-label={t('quotes.filter')}
            className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          >
            {FILTERS.map((option) => (
              <option key={option} value={option}>
                {option === 'all' ? t('quotes.filter.all') : t(`status.${option}`)} (
                {families.filter((family) => matchesFilter(family, option, today)).length})
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {visible.length > 0 ? (
            <QuoteList
              families={visible}
              selectedNumber={selectedNumber}
              today={today}
              onSelect={select}
            />
          ) : (
            <p className="px-4 py-10 text-center text-sm text-slate-700">{t('quotes.noMatch')}</p>
          )}
        </div>
      </section>

      {selected ? (
        <QuoteDetail key={selected.number} family={selected} today={today} onSelect={select} />
      ) : (
        <p className="hidden rounded-lg border border-dashed border-slate-300 px-6 py-12 text-center text-sm text-slate-600 lg:block">
          {t('detail.select')}
        </p>
      )}
      {newQuoteDialog}
    </div>
  );
}
