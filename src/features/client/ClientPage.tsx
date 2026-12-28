import { useMemo, useState, type ReactNode } from 'react';
import {
  clientHistories,
  type ClientHistory,
  type SuggestionReason,
} from '../../domain/client-history';
import { toLocalIsoDate } from '../../domain/dates';
import { clientName, type SavedClient } from '../../domain/library';
import { agreedRevision, groupFamilies, isExpired, type QuoteFamily } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { computeReceivables } from '../../domain/payments';
import { computePricing } from '../../domain/pricing';
import type { NumberLinks } from '../../domain/client-links';
import { computeOverview } from '../../domain/statistics';
import type { MessageKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { runAction, showNotice } from '../../ui/notice';
import { libraryHref, navigate, paymentsHref, quoteHref } from '../../ui/route';
import { usePageTitle } from '../../ui/usePageTitle';
import { ClientDialog } from '../library/EntryDialogs';
import { PickerDialog } from '../library/PickerDialog';
import { Card } from '../overview/Card';
import { Amounts, Counts, Receivables } from '../overview/figures';
import { NewQuoteDialog } from '../quotes/NewQuoteDialog';
import { StatusBadge } from '../quotes/StatusBadge';
import { useWorkspace, workspace } from '../workspace';

const NO_HISTORY: ClientHistory = { families: [], suggestions: [] };
const REASONS: Record<SuggestionReason, MessageKey> = {
  several: 'client.reason.several',
  company: 'client.reason.company',
  email: 'client.reason.email',
  name: 'client.reason.name',
};

/**
 * Everything there is with one client. It is what the client knows as well, so it stays when costs
 * are hidden: costs and profit must not get in here.
 */
export function ClientPage({ id }: { id: string }) {
  const { t } = useI18n();
  const client = useWorkspace((state) => state.clients.find((known) => known.id === id));
  usePageTitle(client ? clientName(client.party) : t('library.clients'));
  return (
    <>
      <Button
        icon="arrowLeft"
        variant="quiet"
        className="mb-2 -ml-3"
        onClick={() => {
          navigate(libraryHref('clients'));
        }}
      >
        {t('client.back')}
      </Button>
      {client ? (
        <Client client={client} />
      ) : (
        <>
          <h1 tabIndex={-1} className="text-2xl font-semibold">
            {t('library.clients')}
          </h1>
          <p className="mt-4 text-stone-700">{t('client.missing')}</p>
        </>
      )}
    </>
  );
}

function Client({ client }: { client: SavedClient }) {
  const { t } = useI18n();
  const clients = useWorkspace((state) => state.clients);
  const quotes = useWorkspace((state) => state.quotes);
  const jobs = useWorkspace((state) => state.jobs);
  const [dialog, setDialog] = useState<'new' | 'edit' | 'pick' | null>(null);
  const closeDialog = () => {
    setDialog(null);
  };
  const today = toLocalIsoDate(new Date());
  const { families, suggestions } = useMemo(
    () => clientHistories(clients, quotes).get(client.id) ?? NO_HISTORY,
    [clients, quotes, client.id],
  );
  const { overview, receivables } = useMemo(() => {
    const own = families.flatMap(({ current, previous }) => [current, ...previous]);
    return {
      overview: computeOverview(own, { period: null, today }),
      receivables: computeReceivables(own, jobs, null),
    };
  }, [families, jobs, today]);

  const { party } = client;
  const name = clientName(party);
  const details = [
    party.name.trim() === name ? '' : party.name,
    party.email,
    party.phone,
    party.taxNumber.trim() && t('doc.taxNumber', { number: party.taxNumber }),
  ].filter((text) => text.trim() !== '');

  /** The row of the quote is gone afterwards, and the focus would be with it. */
  const decide = (
    { number, current }: QuoteFamily,
    message: 'client.linked' | 'client.excluded',
    action: () => Promise<NumberLinks>,
  ) => {
    runAction(t, action, (before) => {
      showNotice('success', t(message, { title: current.title || t('quotes.untitled') }), {
        label: t('common.undo'),
        run: () => {
          runAction(t, () => workspace.setLinks(number, before));
        },
      });
      document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    });
  };
  const link = (family: QuoteFamily) => {
    decide(family, 'client.linked', () => workspace.linkQuote(client.id, family.number));
  };
  const exclude = (family: QuoteFamily) => {
    decide(family, 'client.excluded', () => workspace.excludeQuote(client.id, family.number));
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 tabIndex={-1} className="text-2xl font-semibold wrap-anywhere">
            {name}
          </h1>
          {details.length > 0 && (
            <p className="mt-0.5 text-sm wrap-anywhere text-stone-700">{details.join(' · ')}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            icon="pencil"
            onClick={() => {
              setDialog('edit');
            }}
          >
            {t('library.clients.edit')}
          </Button>
          <Button
            icon="plus"
            variant="main"
            onClick={() => {
              setDialog('new');
            }}
          >
            {t('client.newQuote')}
          </Button>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {families.length > 0 && (
          <>
            <Card title={t('client.account')} note={t('client.account.note')}>
              <Receivables
                receivables={receivables}
                empty={t('client.account.empty')}
                totalLabel={t('client.agreed')}
              />
            </Card>
            <Counts overview={overview} />
            <Amounts
              overview={overview}
              title={t('client.amounts')}
              empty={t('client.amounts.empty')}
            />
          </>
        )}
        {suggestions.length > 0 && (
          <Card title={t('client.suggestions')} note={t('client.suggestions.note')}>
            <ul className="divide-y divide-stone-100 text-sm">
              {suggestions.map(({ family, reason }) => (
                <QuoteRow
                  key={family.number}
                  family={family}
                  today={today}
                  note={t(REASONS[reason])}
                  onExclude={exclude}
                >
                  <Button
                    icon="plus"
                    aria-label={t('client.link.for', { title: titleOf(family, t) })}
                    onClick={() => {
                      link(family);
                    }}
                  >
                    {t('client.link')}
                  </Button>
                </QuoteRow>
              ))}
            </ul>
          </Card>
        )}
        <Card title={t('quotes.title')} note={t('client.quotes.note')}>
          {families.length === 0 ? (
            <p className="text-sm text-stone-700">{t('client.quotes.empty')}</p>
          ) : (
            <ul className="divide-y divide-stone-100 text-sm">
              {families.map((family) => {
                const other = clientName(family.current.client);
                return (
                  <QuoteRow
                    key={family.number}
                    family={family}
                    today={today}
                    note={other === name ? '' : other || t('quotes.noClient')}
                    onExclude={exclude}
                  >
                    {agreedRevision(family) && (
                      <a
                        href={paymentsHref(family.number)}
                        aria-label={t('client.payments.for', { title: titleOf(family, t) })}
                        className="inline-flex min-h-9 items-center px-1 font-medium text-brand underline underline-offset-2"
                      >
                        {t('payments.title')}
                      </a>
                    )}
                  </QuoteRow>
                );
              })}
            </ul>
          )}
          {quotes.length > 0 && (
            <Button
              icon="plus"
              className="mt-3"
              onClick={() => {
                setDialog('pick');
              }}
            >
              {t('client.pick')}
            </Button>
          )}
        </Card>
      </div>

      {dialog === 'new' && <NewQuoteDialog client={client} onClose={closeDialog} />}
      {dialog === 'edit' && (
        <ClientDialog
          client={client}
          onClose={closeDialog}
          onRemoved={() => {
            navigate(libraryHref('clients'));
          }}
        />
      )}
      {dialog === 'pick' && (
        <QuotePicker
          counted={families}
          onPick={(family) => {
            closeDialog();
            link(family);
          }}
          onClose={closeDialog}
        />
      )}
    </>
  );
}

const titleOf = ({ current }: QuoteFamily, t: ReturnType<typeof useI18n>['t']) =>
  current.title || t('quotes.untitled');

interface QuoteRowProps {
  family: QuoteFamily;
  today: string;
  note: string;
  onExclude: (family: QuoteFamily) => void;
  children: ReactNode;
}

function QuoteRow({ family, today, note, onExclude, children }: QuoteRowProps) {
  const { t, formatDate, formatMoney } = useI18n();
  const { current } = family;
  const title = titleOf(family, t);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
      <span className="min-w-0 flex-1 basis-60 wrap-anywhere">
        <a
          href={quoteHref(current.id)}
          className="font-medium text-brand underline underline-offset-2"
        >
          {title}
        </a>
        <span className="mt-0.5 block text-xs text-stone-600">
          {[formatQuoteNumber(current), formatDate(current.issueDate), note]
            .filter((text) => text !== '')
            .join(' · ')}
        </span>
      </span>
      <StatusBadge status={current.status} expired={isExpired(current, today)} />
      <span className="ml-auto text-right font-medium tabular-nums sm:min-w-32">
        {formatMoney(computePricing(current).payable, current.currency)}
      </span>
      <span className="flex basis-full flex-wrap items-center justify-end gap-x-2 md:min-w-64 md:basis-auto">
        {children}
        <Button
          variant="quiet"
          aria-label={t('client.exclude.for', { title })}
          onClick={() => {
            onExclude(family);
          }}
        >
          {t('client.exclude')}
        </Button>
      </span>
    </li>
  );
}

interface QuotePickerProps {
  counted: readonly QuoteFamily[];
  onPick: (family: QuoteFamily) => void;
  onClose: () => void;
}

/** For quotes that nothing connects to the client, and to bring back one that was ruled out. */
function QuotePicker({ counted, onPick, onClose }: QuotePickerProps) {
  const { t, formatMoney } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const others = useMemo(() => {
    const numbers = new Set(counted.map(({ number }) => number));
    return groupFamilies(quotes).filter(({ number }) => !numbers.has(number));
  }, [quotes, counted]);
  return (
    <PickerDialog
      title={t('client.pick')}
      searchLabel={t('quotes.search')}
      emptyText={t('client.pick.empty')}
      groups={[
        {
          entries: others.map((family) => ({
            id: family.number,
            title: titleOf(family, t),
            detail: [
              formatQuoteNumber(family.current),
              clientName(family.current.client) || t('quotes.noClient'),
            ].join(' · '),
            aside: formatMoney(computePricing(family.current).payable, family.current.currency),
          })),
        },
      ]}
      onPick={(number) => {
        const family = others.find((candidate) => candidate.number === number);
        if (family) onPick(family);
      }}
      onClose={onClose}
    />
  );
}
