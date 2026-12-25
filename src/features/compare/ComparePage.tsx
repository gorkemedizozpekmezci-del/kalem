import { useMemo } from 'react';
import { toClientQuote } from '../../domain/client-quote';
import { compareQuotes } from '../../domain/comparison';
import { groupFamilies } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { SelectField } from '../../ui/fields';
import { compareHref, LIST_HREF, navigate } from '../../ui/route';
import { Icon } from '../../ui/Icon';
import { usePageTitle } from '../../ui/usePageTitle';
import { useWorkspace } from '../workspace';
import { ComparisonView } from './ComparisonView';

interface ComparePageProps {
  beforeId: string;
  afterId: string;
}

export function ComparePage({ beforeId, afterId }: ComparePageProps) {
  const { t } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const after = quotes.find(({ id }) => id === afterId);
  const revisions = useMemo(() => {
    const family = groupFamilies(quotes).find(({ number }) => number === after?.number);
    return family ? [family.current, ...family.previous] : [];
  }, [quotes, after?.number]);
  const before = revisions.find(({ id }) => id === beforeId);
  usePageTitle(t('compare.title'));

  return (
    <>
      <a
        href={LIST_HREF}
        className="-ml-3 inline-flex min-h-9 items-center gap-1.5 px-3 text-sm font-medium text-stone-700 hover:text-stone-950"
      >
        <Icon name="arrowLeft" />
        {t('quotes.title')}
      </a>
      <h1 tabIndex={-1} className="mt-1 text-2xl font-semibold">
        {t('compare.title')}
      </h1>
      {before && after && before.revision < after.revision ? (
        <Revisions revisions={revisions} before={before} after={after} />
      ) : (
        <p className="mt-4 text-stone-800">{t('compare.notFound')}</p>
      )}
    </>
  );
}

interface RevisionsProps {
  /** Newest first. */
  revisions: Quote[];
  before: Quote;
  after: Quote;
}

function Revisions({ revisions, before, after }: RevisionsProps) {
  const { t, formatDate } = useI18n();
  const comparison = useMemo(
    () => compareQuotes(toClientQuote(before), toClientQuote(after)),
    [before, after],
  );
  const olderThan = (quote: Quote) => revisions.filter(({ revision }) => revision < quote.revision);
  const toOptions = (choices: Quote[]) =>
    choices.map(
      (quote) =>
        [
          quote.id,
          `${formatQuoteNumber(quote)} · ${t(`status.${quote.status}`)} · ${formatDate(quote.issueDate)}`,
        ] as const,
    );

  const chooseAfter = (id: string) => {
    const next = revisions.find((quote) => quote.id === id);
    if (!next) return;
    // The older side stays, unless it would no longer be the older one.
    const older = olderThan(next);
    const base = older.find((quote) => quote.id === before.id) ?? older[0];
    if (base) navigate(compareHref(base.id, id));
  };

  return (
    <>
      <p className="mt-1 break-words text-stone-700">{after.title || t('quotes.untitled')}</p>
      <div className="mt-4 mb-2 grid gap-3 sm:max-w-2xl sm:grid-cols-2">
        <SelectField
          label={t('compare.before')}
          value={before.id}
          options={toOptions(olderThan(after))}
          onChange={(id) => {
            navigate(compareHref(id, after.id));
          }}
        />
        <SelectField
          label={t('compare.after')}
          value={after.id}
          options={toOptions(revisions.slice(0, -1))}
          onChange={chooseAfter}
        />
      </div>
      <p className="mb-4 text-sm text-stone-600">{t('compare.scope')}</p>
      <ComparisonView
        comparison={comparison}
        names={[formatQuoteNumber(before), formatQuoteNumber(after)]}
      />
    </>
  );
}
