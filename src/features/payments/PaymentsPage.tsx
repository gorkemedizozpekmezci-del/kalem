import { useMemo, useState, type ReactNode } from 'react';
import { DocumentLayer } from '../../document/DocumentLayer';
import { DocumentPreview } from '../../document/DocumentPreview';
import type { DocumentInfo, DocumentLayout } from '../../document/layout';
import { buildPaymentSummary } from '../../document/payment-summary';
import { formatDue, paymentName } from '../../document/text';
import { accountFor, isSameAccount, isValidIban } from '../../domain/bank';
import { toClientQuote } from '../../domain/client-quote';
import { toLocalIsoDate } from '../../domain/dates';
import type { Job, Payment } from '../../domain/job';
import { agreedRevision, groupFamilies } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { toPaymentSummary } from '../../domain/payment-summary';
import { computeBalance, type PaymentRow } from '../../domain/payments';
import type { Quote } from '../../domain/quote';
import { createI18n } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { clearNotice, runAction, showNotice } from '../../ui/notice';
import { LIST_HREF, navigate, quoteHref } from '../../ui/route';
import { usePageTitle } from '../../ui/usePageTitle';
import { SettingsDialog } from '../settings/SettingsDialog';
import { useWorkspace, workspace } from '../workspace';
import { BalanceList } from './BalanceList';

/** What an approved quote brings in, next to the sheet about it for the client. */
export function PaymentsPage({ number }: { number: string }) {
  const { t } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const job = useWorkspace((state) => state.jobs.find(({ id }) => id === number));
  const quote = useMemo(() => {
    const family = groupFamilies(quotes).find((candidate) => candidate.number === number);
    return family ? agreedRevision(family) : null;
  }, [quotes, number]);
  usePageTitle(t('payments.title'));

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
        {t('payments.title')}
      </h1>
      {quote ? (
        <Payments key={quote.id} quote={quote} job={job ?? null} />
      ) : (
        <p className="mt-4 text-stone-700">{t('payments.notApproved')}</p>
      )}
    </>
  );
}

function Payments({ quote, job }: { quote: Quote; job: Job | null }) {
  const { t } = useI18n();
  const profile = useWorkspace((state) => state.settings.profile);
  const account = accountFor(profile, quote.currency);
  const today = toLocalIsoDate(new Date());
  const [layout, setLayout] = useState<DocumentLayout | null>(null);
  const { info, content, remaining } = useMemo(() => {
    const summary = toPaymentSummary(quote, job, account, today);
    const { t: say } = createI18n(summary.language);
    const about: DocumentInfo = {
      ...summary,
      isDraft: false,
      title: `${say('doc.summary.title')} ${summary.title}`,
      footnote: say('doc.summary.notInvoice'),
    };
    return {
      info: about,
      content: buildPaymentSummary(summary),
      remaining: summary.remaining,
    };
  }, [quote, job, account, today]);

  return (
    <>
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
      <div className="mt-4 grid items-start gap-6 lg:grid-cols-2">
        <PaymentRows quote={quote} job={job} />
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t('payments.summary')}</h2>
            <Button
              icon="print"
              variant="main"
              onClick={() => {
                window.print();
              }}
            >
              {t('editor.print')}
            </Button>
          </div>
          {/* Once everything is paid, the summary names no account. */}
          {remaining > 0 && <BankNotes quote={quote} />}
          <DocumentLayer info={info} content={content} layout={layout} onLayout={setLayout} />
          {layout && <DocumentPreview layout={layout} />}
        </section>
      </div>
    </>
  );
}

const rowId = (key: string) => `payment-row-${key}`;

/** After the click, the button is gone, or even the row, and the focus would be with it. */
function focusIn(key: string, selector: string) {
  requestAnimationFrame(() => {
    const target = document.getElementById(rowId(key))?.querySelector<HTMLElement>(selector);
    (target ?? document.querySelector<HTMLElement>('main h1'))?.focus();
  });
}

interface PaidOnProps {
  label: string;
  value: string;
  onChange: (date: string) => void;
}

/** Shows what is typed until it is saved: going back to the old date would interrupt the typing. */
function PaidOn({ label, value, onChange }: PaidOnProps) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div
      onBlur={() => {
        setTyped(null);
      }}
    >
      <DateField
        label={label}
        labelClassName="sr-only"
        value={typed ?? value}
        onChange={(date) => {
          if (date === null) return;
          setTyped(date);
          onChange(date);
        }}
      />
    </div>
  );
}

function PaymentRows({ quote, job }: { quote: Quote; job: Job | null }) {
  const i18n = useI18n();
  const { t, formatMoney } = i18n;
  const balance = computeBalance(quote, job);
  const dues = useMemo(
    () => new Map(toClientQuote(quote).paymentStages.map(({ id, due }) => [id, due])),
    [quote],
  );

  const remove = (row: PaymentRow, payment: Payment) => {
    runAction(
      t,
      () => workspace.removePayment(quote.number, payment.id),
      () => {
        showNotice('success', t('payments.removed'), {
          label: t('common.undo'),
          run: () => {
            clearNotice();
            runAction(t, () => workspace.restorePayment(quote.number, payment));
          },
        });
        focusIn(row.key, 'button');
      },
    );
  };

  return (
    <section className="min-w-0 rounded-lg border border-stone-200 bg-white p-4 text-sm sm:p-5">
      <BalanceList balance={balance} />
      <ul className="mt-4 divide-y divide-stone-200 border-t border-stone-200">
        {balance.rows.map((row) => {
          const name = paymentName(row, i18n);
          const due = row.stageId === null ? undefined : dues.get(row.stageId);
          const { payment } = row;
          return (
            <li key={row.key} id={rowId(row.key)} className="py-3">
              <div className="flex flex-wrap justify-between gap-x-4">
                <h2 className="min-w-0 font-semibold break-words">{name}</h2>
                <p className="ml-auto font-semibold tabular-nums">
                  {payment
                    ? formatMoney(payment.received.amount, payment.received.currency)
                    : formatMoney(row.open, quote.currency)}
                </p>
              </div>
              {due && <p className="text-stone-600">{formatDue(due, i18n)}</p>}
              {payment && row.planned !== null && row.planned !== payment.received.amount && (
                <p className="text-stone-700">
                  {t('payments.planned', { amount: formatMoney(row.planned, quote.currency) })}
                </p>
              )}
              {!payment && row.planned !== null && row.open < row.planned && (
                <p className="text-stone-700">{t('payments.reduced')}</p>
              )}
              {payment && (
                <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2">
                  <span className="flex min-h-9 items-center gap-1.5 font-medium text-emerald-800">
                    <Icon name="check" />
                    {t('payments.paid')}
                  </span>
                  <PaidOn
                    label={t('payments.paidOn', { name })}
                    value={payment.paidOn}
                    onChange={(paidOn) => {
                      runAction(t, () =>
                        workspace.changePaymentDate(quote.number, payment.id, paidOn),
                      );
                    }}
                  />
                  <Button
                    variant="quiet"
                    aria-label={t('payments.remove.for', { name })}
                    onClick={() => {
                      remove(row, payment);
                    }}
                  >
                    {t('payments.remove')}
                  </Button>
                </div>
              )}
              {!payment && row.open > 0 && (
                <Button
                  icon="check"
                  className="mt-2"
                  aria-label={t('payments.mark.for', { name })}
                  onClick={() => {
                    runAction(
                      t,
                      () => workspace.markPaid(quote.number, row.key),
                      () => {
                        focusIn(row.key, 'input');
                      },
                    );
                  }}
                >
                  {t('payments.mark')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {balance.hasForeignPayments && (
        <p className="border-t border-stone-200 pt-3 text-stone-700">{t('doc.summary.foreign')}</p>
      )}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950">
      {children}
    </div>
  );
}

/** Says where the bank details in the summary come from when that is not obvious. */
function BankNotes({ quote }: { quote: Quote }) {
  const { t } = useI18n();
  const profile = useWorkspace((state) => state.settings.profile);
  const [isSettingUp, setIsSettingUp] = useState(false);
  const account = accountFor(profile, quote.currency);
  let text = null;
  if (!account) text = t('payments.bank.missing', { currency: quote.currency });
  else if (!isValidIban(account.iban)) text = t('bank.iban.doubtful');
  else if (quote.bank && !isSameAccount(account, quote.bank)) text = t('payments.bank.changed');
  return (
    <>
      {text !== null && (
        <Note>
          <p className="min-w-0 flex-1 basis-56">{text}</p>
          <Button
            icon="settings"
            onClick={() => {
              setIsSettingUp(true);
            }}
          >
            {t('editor.sender.openSettings')}
          </Button>
        </Note>
      )}
      {isSettingUp && (
        <SettingsDialog
          initialCurrency={quote.currency}
          onClose={() => {
            setIsSettingUp(false);
          }}
        />
      )}
    </>
  );
}
