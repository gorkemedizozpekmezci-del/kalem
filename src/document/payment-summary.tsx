/** The blocks of the payment summary, which shares its parts and its look with the quote. */
import type { ReactNode } from 'react';
import { formatQuoteNumber } from '../domain/numbering';
import type { PaymentSummary } from '../domain/payment-summary';
import { createI18n } from '../i18n';
import {
  BankDetails,
  DocumentHeader,
  partyColumns,
  type DocumentBlock,
  type DocumentContent,
} from './blocks';
import { formatDue, isFilled, paymentName } from './text';

export function buildPaymentSummary(summary: PaymentSummary): DocumentContent {
  const i18n = createI18n(summary.language);
  const { t, formatDate, formatMoney } = i18n;
  const money = (amount: number) => formatMoney(amount, summary.currency);
  const blocks: DocumentBlock[] = [
    {
      kind: 'node',
      key: 'header',
      node: (
        <DocumentHeader
          sender={summary.sender}
          brand={summary.brand}
          title={t('doc.summary.title')}
          meta={[
            [t('doc.number'), formatQuoteNumber(summary)],
            [t('doc.issueDate'), formatDate(summary.date)],
          ]}
        />
      ),
    },
    {
      kind: 'node',
      key: 'notice',
      node: (
        <div className="doc-notice">
          <p className="doc-strong">{t('doc.summary.notInvoice')}</p>
          {isFilled(summary.title) && <p>{summary.title}</p>}
        </div>
      ),
    },
  ];
  const add = (key: string, node: ReactNode, keepWithNext = false) => {
    blocks.push({ kind: 'node', key, node, keepWithNext });
  };
  const addHeading = (key: string, title: string) => {
    add(
      key,
      <div className="doc-heading">
        <h2>{title}</h2>
      </div>,
      true,
    );
  };

  const parties = partyColumns(summary, i18n);
  if (parties) add('parties', parties);

  addHeading('payments', t('doc.summary.payments'));
  for (const { key, kind, position, label, due, planned, paid } of summary.rows) {
    blocks.push({
      kind: 'node',
      key,
      header: 'summary',
      node: (
        <div role="row" className="doc-row doc-summary doc-ruled">
          <p role="cell" className="doc-strong">
            {paymentName({ kind, position, label }, i18n)}
          </p>
          <p role="cell">{due === null ? '–' : formatDue(due, i18n)}</p>
          <p role="cell">{planned === null ? '–' : money(planned)}</p>
          <div role="cell">
            <p>{paid === null ? '–' : formatMoney(paid.amount, paid.currency)}</p>
            {paid !== null && <p className="doc-small">{formatDate(paid.date)}</p>}
          </div>
        </div>
      ),
    });
  }
  blocks.push({ kind: 'spacer', key: 'totals:space' });
  const totals: [key: string, label: string, amount: number][] = [
    ['total', t('doc.payable'), summary.payable],
    ['received', t('doc.summary.received'), summary.received],
    ...(summary.overpaid > 0
      ? [['overpaid', t('doc.summary.overpaid'), summary.overpaid] as [string, string, number]]
      : []),
  ];
  for (const [key, label, amount] of totals) {
    add(
      key,
      <div className="doc-total">
        <p>{label}</p>
        <p>{money(amount)}</p>
      </div>,
      true,
    );
  }
  add(
    'remaining',
    <div className="doc-total doc-payable">
      <p>{t('doc.summary.remaining')}</p>
      <p>{money(summary.remaining)}</p>
    </div>,
  );
  if (summary.hasForeignPayments) {
    add('foreign', <p className="doc-small">{t('doc.summary.foreign')}</p>);
  }

  // Once everything is paid, nobody needs to know where to.
  if (summary.bank && summary.remaining > 0) {
    addHeading('bank', t('doc.bank'));
    add('bank:details', <BankDetails account={summary.bank} i18n={i18n} />);
  }

  return {
    blocks,
    headers: {
      summary: (
        <div role="row" className="doc-row doc-summary doc-table-header">
          <p role="columnheader">{t('doc.column.stage')}</p>
          <p role="columnheader">{t('doc.column.due')}</p>
          <p role="columnheader">{t('doc.column.amountDue')}</p>
          <p role="columnheader">{t('doc.summary.received')}</p>
        </div>
      ),
    },
  };
}
