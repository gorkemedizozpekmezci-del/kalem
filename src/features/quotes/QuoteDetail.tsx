import { useMemo, useState } from 'react';
import { createClientFinder } from '../../domain/client-history';
import {
  agreedRevision,
  allowedStatuses,
  canRevise,
  isExpired,
  type QuoteFamily,
} from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { computeBalance } from '../../domain/payments';
import { computePricing } from '../../domain/pricing';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { runAction, showNotice } from '../../ui/notice';
import {
  clientHref,
  compareHref,
  jobHref,
  navigate,
  paymentsHref,
  quoteHref,
} from '../../ui/route';
import { ExportDialog } from '../backup/ExportDialog';
import { FollowUpDialog } from '../follow-up/FollowUpDialog';
import { SaveTemplateDialog } from '../library/TemplateDialogs';
import { BalanceList } from '../payments/BalanceList';
import { usePrivacy } from '../privacy';
import { useActivePackageName } from '../useActivePackageName';
import { useWorkspace, workspace } from '../workspace';
import { SendDialog } from './SendDialog';
import { STATUS_ICONS, StatusBadge } from './StatusBadge';
import { useStatusChange } from './useStatusChange';

interface QuoteDetailProps {
  family: QuoteFamily;
  today: string;
  onSelect: (number: string | null) => void;
}

export function QuoteDetail({ family, today, onSelect }: QuoteDetailProps) {
  const { t, formatDate, formatMoney } = useI18n();
  const [dialog, setDialog] = useState<
    'send' | 'delete' | 'discard' | 'export' | 'template' | 'follow-up' | null
  >(null);
  const { number, current, previous } = family;
  const displayNumber = formatQuoteNumber(current);
  const packageName = useActivePackageName(current);
  const job = useWorkspace((state) => state.jobs.find(({ id }) => id === number));
  const clients = useWorkspace((state) => state.clients);
  const { client } = useMemo(() => createClientFinder(clients)(family), [clients, family]);
  const name = current.client.company || current.client.name || t('quotes.noClient');
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const agreed = agreedRevision(family);
  const isAnythingPaid = job !== undefined && job.payments.length > 0;
  const isAnythingSpent =
    job !== undefined &&
    (job.actuals.length + job.unplanned.length > 0 || job.completedOn !== null);
  // While costs are hidden, the warning must not say that there are any.
  let jobWarning: 'delete.job' | 'delete.payments' | 'delete.notes' | null = null;
  if (isAnythingSpent) jobWarning = isMarginHidden ? 'delete.notes' : 'delete.job';
  else if (isAnythingPaid) jobWarning = 'delete.payments';
  const hasPayments = agreed !== null || isAnythingPaid;
  const pricing = computePricing(current);
  const money = (amount: number) => formatMoney(amount, current.currency);
  const closeDialog = () => {
    setDialog(null);
  };

  const [setStatus, approval] = useStatusChange(current);
  const openCreated = (created: Quote) => {
    showNotice('success', t('notice.created', { number: formatQuoteNumber(created) }));
    onSelect(created.number);
    navigate(quoteHref(created.id));
  };

  return (
    <article className="rounded-lg border border-stone-200 bg-white p-5">
      <Button
        icon="arrowLeft"
        variant="quiet"
        className="-mt-2 mb-2 -ml-3 lg:hidden"
        onClick={() => {
          onSelect(null);
        }}
      >
        {t('detail.back')}
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600 tabular-nums">{displayNumber}</p>
        <StatusBadge status={current.status} expired={isExpired(current, today)} />
      </div>
      <h2 className="mt-1 text-xl font-semibold break-words">
        {current.title || t('quotes.untitled')}
      </h2>
      <p className="text-sm wrap-anywhere text-stone-700">
        {client ? (
          <a
            href={clientHref(client.id)}
            title={t('client.open')}
            className="font-medium text-brand underline underline-offset-2"
          >
            {name}
          </a>
        ) : (
          name
        )}
      </p>

      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5 text-sm [&>dd]:text-right [&>dd]:tabular-nums [&>dt]:text-stone-600">
        <dt>{t('detail.issued')}</dt>
        <dd>{formatDate(current.issueDate)}</dd>
        <dt>{t('detail.validUntil')}</dt>
        <dd>{formatDate(current.validUntil)}</dd>
        {packageName !== null && (
          <>
            <dt>{t(current.status === 'approved' ? 'packages.accepted' : 'packages.default')}</dt>
            <dd className="min-w-0 wrap-anywhere">{packageName}</dd>
          </>
        )}
        <dt>{t('detail.netTotal')}</dt>
        <dd>{money(pricing.netTotal)}</dd>
        <dt>{t('detail.tax')}</dt>
        <dd>{money(pricing.taxTotal)}</dd>
        {current.withholding.enabled && (
          <>
            <dt>{t('detail.withholding')}</dt>
            <dd>{money(-pricing.withholding)}</dd>
          </>
        )}
        <dt className="mt-1 border-t border-stone-200 pt-2 font-semibold text-stone-900!">
          {t('detail.payable')}
        </dt>
        <dd className="mt-1 border-t border-stone-200 pt-2 font-semibold">
          {money(pricing.payable)}
        </dd>
      </dl>

      {hasPayments && (
        <section className="mt-4 border-t border-stone-200 pt-4 text-sm">
          <h3 className="mb-2 font-semibold">
            {t('payments.title')}
            {agreed && agreed !== current && (
              <span className="font-normal text-stone-600"> ({formatQuoteNumber(agreed)})</span>
            )}
          </h3>
          {agreed ? (
            <>
              <BalanceList balance={computeBalance(agreed, job)} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  icon="wallet"
                  onClick={() => {
                    navigate(paymentsHref(number));
                  }}
                >
                  {t('payments.open')}
                </Button>
                {!isMarginHidden && (
                  <Button
                    icon="chart"
                    title={t('job.open.hint')}
                    onClick={() => {
                      navigate(jobHref(number));
                    }}
                  >
                    {t('job.title')}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <p className="text-stone-700">{t('payments.waiting')}</p>
          )}
        </section>
      )}

      {current.status !== 'draft' && (
        <p className="mt-4 text-sm text-stone-700">{t('detail.locked')}</p>
      )}

      <div role="group" aria-label={t('detail.changeStatus')} className="mt-4 flex flex-wrap gap-2">
        <Button
          icon={current.status === 'draft' ? 'pencil' : 'eye'}
          variant="primary"
          onClick={() => {
            navigate(quoteHref(current.id));
          }}
        >
          {t(current.status === 'draft' ? 'detail.edit' : 'detail.view')}
        </Button>
        {allowedStatuses(current.status).map((status) => (
          <Button
            key={status}
            icon={STATUS_ICONS[status]}
            onClick={() => {
              if (current.status === 'draft') setDialog('send');
              else setStatus(status);
            }}
          >
            {status !== 'draft' && t(`detail.markAs.${status}`)}
          </Button>
        ))}
        {current.status === 'sent' && (
          <Button
            icon="message"
            onClick={() => {
              setDialog('follow-up');
            }}
          >
            {t('followUp.open')}
          </Button>
        )}
        {canRevise(family) && (
          <Button
            icon="revision"
            onClick={() => {
              runAction(t, () => workspace.revise(number), openCreated);
            }}
          >
            {t('detail.revise')}
          </Button>
        )}
      </div>

      <div className="mt-4 border-t border-stone-200 pt-3">
        <div className="-mx-3 flex flex-wrap">
          <Button
            icon="copy"
            variant="quiet"
            onClick={() => {
              runAction(t, () => workspace.duplicate(current.id), openCreated);
            }}
          >
            {t('detail.duplicate')}
          </Button>
          <Button
            icon="template"
            variant="quiet"
            onClick={() => {
              setDialog('template');
            }}
          >
            {t('template.save')}
          </Button>
          <Button
            icon="code"
            variant="quiet"
            onClick={() => {
              setDialog('export');
            }}
          >
            {t('detail.export')}
          </Button>
          {current.status === 'draft' && previous.length > 0 && (
            <Button
              icon="trash"
              variant="quietDanger"
              onClick={() => {
                setDialog('discard');
              }}
            >
              {t('detail.discard')}
            </Button>
          )}
          <Button
            icon="trash"
            variant="quietDanger"
            onClick={() => {
              setDialog('delete');
            }}
          >
            {t('detail.delete')}
          </Button>
        </div>
      </div>

      {previous[0] && (
        <section className="mt-4 border-t border-stone-200 pt-4">
          <h3 className="text-sm font-semibold">
            {t('detail.history')}{' '}
            <span className="font-normal text-stone-600">({t('detail.historyNote')})</span>
          </h3>
          <ul className="mt-2 divide-y divide-stone-100 text-sm">
            {previous.map((quote) => (
              <li key={quote.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <a
                  href={quoteHref(quote.id)}
                  className="font-medium text-brand tabular-nums underline underline-offset-2"
                >
                  {formatQuoteNumber(quote)}
                </a>
                <StatusBadge status={quote.status} expired={false} />
                <span className="text-stone-600">{formatDate(quote.issueDate)}</span>
                <span className="ml-auto tabular-nums">
                  {formatMoney(computePricing(quote).payable, quote.currency)}
                </span>
              </li>
            ))}
          </ul>
          <Button
            icon="compare"
            className="mt-2"
            onClick={() => {
              if (previous[0]) navigate(compareHref(previous[0].id, current.id));
            }}
          >
            {t('compare.title')}
          </Button>
        </section>
      )}

      {approval}
      {dialog === 'export' && <ExportDialog family={family} onClose={closeDialog} />}
      {dialog === 'template' && <SaveTemplateDialog quote={current} onClose={closeDialog} />}
      {dialog === 'follow-up' && <FollowUpDialog quote={current} onClose={closeDialog} />}
      {dialog === 'send' && <SendDialog family={family} onClose={closeDialog} />}
      {dialog === 'discard' && (
        <Dialog
          title={t('discard.title', { number: displayNumber })}
          onClose={closeDialog}
          actions={
            <>
              <Button onClick={closeDialog}>{t('common.cancel')}</Button>
              <Button
                icon="trash"
                variant="danger"
                onClick={() => {
                  closeDialog();
                  runAction(
                    t,
                    () => workspace.discardRevision(number),
                    () => {
                      showNotice('success', t('notice.deleted', { number: displayNumber }));
                    },
                  );
                }}
              >
                {t('detail.discard')}
              </Button>
            </>
          }
        >
          {t('discard.body')}
        </Dialog>
      )}
      {dialog === 'delete' && (
        <Dialog
          title={t('delete.title', { number })}
          onClose={closeDialog}
          actions={
            <>
              <Button onClick={closeDialog}>{t('common.cancel')}</Button>
              <Button
                icon="trash"
                variant="danger"
                onClick={() => {
                  runAction(
                    t,
                    () => workspace.remove(number),
                    () => {
                      showNotice('success', t('notice.deleted', { number }));
                      onSelect(null);
                    },
                  );
                }}
              >
                {t('detail.delete')}
              </Button>
            </>
          }
        >
          <p>{t('delete.body')}</p>
          {jobWarning && <p className="mt-2">{t(jobWarning)}</p>}
          <p className="mt-2 font-medium">
            {t('delete.revisions', { count: previous.length + 1 })}
          </p>
        </Dialog>
      )}
    </article>
  );
}
