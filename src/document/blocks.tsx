/**
 * Turns a `ClientQuote` into the flat list of blocks that `paginate` distributes over pages.
 *
 * Blocks must not have outer margins (they would be missing from the measured height), and color
 * is applied through text and borders only, which print even with background graphics turned off.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { ClientLine, ClientPaymentDue, ClientQuote } from '../domain/client-quote';
import { formatQuoteNumber } from '../domain/numbering';
import { createI18n, type I18n, type MessageKey } from '../i18n';

interface BlockBase {
  key: string;
  keepWithNext?: boolean;
  /** Key into `DocumentContent.headers`. */
  header?: TableHeader;
}
export type DocumentBlock = BlockBase &
  (
    | { kind: 'node'; node: ReactNode }
    /** Free text; may continue on the next page. */
    | { kind: 'text'; text: string; className: string }
    | { kind: 'spacer' }
  );

export type TableHeader = 'items' | 'optional' | 'payment' | 'timeline';

export interface DocumentContent {
  blocks: DocumentBlock[];
  headers: Record<TableHeader, ReactNode>;
}

type ClientParty = ClientQuote['sender'];
type Milestone = ClientQuote['timeline']['milestones'][number];

const MAX_ADDRESS_LINES = 6;
/** Totals stay on one page, unless there are so many tax rates that this could not work. */
const MAX_TAXES_KEPT_TOGETHER = 10;

const isFilled = (text: string) => text.trim() !== '';

function addressLines(address: string): string[] {
  const lines = address
    .split('\n')
    .map((line) => line.trim())
    .filter(isFilled);
  return lines.length > MAX_ADDRESS_LINES ? [lines.join(', ')] : lines;
}

function Header({ quote, i18n }: { quote: ClientQuote; i18n: I18n }) {
  const { t, formatDate } = i18n;
  const { sender, brand } = quote;
  const meta: [MessageKey, string][] = [
    ['doc.number', formatQuoteNumber(quote)],
    ['doc.issueDate', formatDate(quote.issueDate)],
    ['doc.validUntil', formatDate(quote.validUntil)],
  ];
  return (
    <div className="doc-header">
      <div className="doc-header-top">
        {brand.logoDataUrl === null ? (
          <p className="doc-wordmark">{sender.company || sender.name}</p>
        ) : (
          <img className="doc-logo" src={brand.logoDataUrl} alt={sender.company || sender.name} />
        )}
        <dl className="doc-meta">
          {meta.map(([key, value]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <h1 className="doc-title">{isFilled(quote.title) ? quote.title : t('doc.untitled')}</h1>
    </div>
  );
}

/** The filled-in details of a party, most important first. */
function partyLines(party: ClientParty, { t }: I18n): string[] {
  const taxNumber = isFilled(party.taxNumber)
    ? t('doc.taxNumber', { number: party.taxNumber })
    : '';
  return [
    party.company,
    party.name,
    ...addressLines(party.address),
    [party.taxOffice, taxNumber].filter(isFilled).join(' · '),
    party.email,
    party.phone,
    party.website,
  ].filter(isFilled);
}

function LineRow({ line, note, quote, i18n }: LineRowProps) {
  const { t, formatMoney, formatRate, formatQuantity } = i18n;
  return (
    <div className="doc-row doc-items doc-ruled">
      <div>
        <p className="doc-strong">{isFilled(line.title) ? line.title : t('doc.untitledItem')}</p>
        {note !== undefined && isFilled(note) && <p className="doc-small">{note}</p>}
        {line.discount > 0 && (
          <p className="doc-small">
            {line.discountRateBps === null
              ? t('doc.discount')
              : t('doc.discountRate', { rate: formatRate(line.discountRateBps) })}
            {': '}
            {formatMoney(-line.discount, quote.currency)}
          </p>
        )}
      </div>
      <p>{formatQuantity(line.quantityMilli, line.unit)}</p>
      <p>{formatMoney(line.unitPrice, quote.currency)}</p>
      <p>{formatRate(line.taxRateBps)}</p>
      <p>{formatMoney(line.net, quote.currency)}</p>
    </div>
  );
}
interface LineRowProps {
  line: ClientLine;
  note?: string;
  quote: ClientQuote;
  i18n: I18n;
}

function MilestoneRow({ milestone, totalDays, i18n }: MilestoneRowProps) {
  const { t } = i18n;
  const position: CSSProperties = {
    marginLeft: `${((milestone.startDay - 1) / totalDays) * 100}%`,
    width: `${((milestone.endDay - milestone.startDay + 1) / totalDays) * 100}%`,
  };
  return (
    <div className="doc-row doc-timeline doc-ruled">
      <div>
        <p className="doc-strong">
          {isFilled(milestone.title) ? milestone.title : t('doc.untitledMilestone')}
        </p>
        <p className="doc-small">{formatPeriod(milestone, i18n)}</p>
      </div>
      <div className="doc-track">
        <div className="doc-bar" style={position} />
      </div>
    </div>
  );
}
interface MilestoneRowProps {
  milestone: Milestone;
  totalDays: number;
  i18n: I18n;
}

function formatPeriod(milestone: Milestone, { t, formatDate }: I18n): string {
  const { startDay, endDay, startDate, endDate } = milestone;
  if (startDate !== null && endDate !== null) {
    return startDate === endDate
      ? formatDate(startDate)
      : `${formatDate(startDate)} – ${formatDate(endDate)}`;
  }
  return startDay === endDay
    ? t('doc.day', { day: startDay })
    : t('doc.days', { start: startDay, end: endDay });
}

function formatDue(due: ClientPaymentDue, { t, formatDate }: I18n): string {
  switch (due.kind) {
    case 'acceptance':
      return t('doc.due.acceptance');
    case 'date':
      return formatDate(due.date);
    case 'milestone':
      return t('doc.due.milestone', {
        title: isFilled(due.milestoneTitle) ? due.milestoneTitle : t('doc.untitledMilestone'),
      });
  }
}

function SignatureParty({ label, party, i18n }: { label: string; party: ClientParty; i18n: I18n }) {
  return (
    <div>
      <p className="doc-label">{label}</p>
      <p className="doc-strong doc-signature-name">{party.company}</p>
      <p className="doc-signature-name">{party.name}</p>
      <p className="doc-signature-line">{i18n.t('doc.signature.date')}</p>
      <p className="doc-signature-line doc-signature-space">{i18n.t('doc.signature.sign')}</p>
    </div>
  );
}

export function buildDocument(quote: ClientQuote): DocumentContent {
  const i18n = createI18n(quote.language);
  const { t, formatMoney, formatRate, formatDate } = i18n;
  const money = (amount: number) => formatMoney(amount, quote.currency);
  const { totals, timeline } = quote;
  const blocks: DocumentBlock[] = [];

  const add = (key: string, node: ReactNode, options: Omit<BlockBase, 'key'> = {}) => {
    blocks.push({ kind: 'node', key, node, ...options });
  };
  const addSpacer = (key: string) => {
    blocks.push({ kind: 'spacer', key: `${key}:space` });
  };
  const addHeading = (key: string, title: string, note?: string) => {
    add(
      key,
      <div className="doc-heading">
        <h2>{title}</h2>
        {note !== undefined && <p className="doc-small">{note}</p>}
      </div>,
      { keepWithNext: true },
    );
  };
  const addLine = (line: ClientLine, header: TableHeader, keepWithNext: boolean, note?: string) => {
    // Ids are only unique among lines, sections and so on, hence the prefixes.
    const key = `line:${line.id}`;
    const hasDescription = isFilled(line.description);
    add(
      key,
      <LineRow line={line} quote={quote} i18n={i18n} {...(note !== undefined && { note })} />,
      { header, keepWithNext: keepWithNext || hasDescription },
    );
    if (hasDescription) {
      blocks.push({
        kind: 'text',
        key: `${key}:description`,
        text: line.description.trimEnd(),
        className: 'doc-text doc-description',
        header,
      });
      addSpacer(key);
    }
  };
  const addText = (key: string, title: string, text: string) => {
    if (!isFilled(text)) return;
    addHeading(key, title);
    blocks.push({
      kind: 'text',
      key: `${key}:text`,
      text: text.trimEnd(),
      className: 'doc-text',
    });
  };

  add('header', <Header quote={quote} i18n={i18n} />);
  const parties = [
    { label: t('doc.sender'), lines: partyLines(quote.sender, i18n) },
    { label: t('doc.client'), lines: partyLines(quote.client, i18n) },
  ].filter(({ lines }) => lines.length > 0);
  if (parties.length > 0) {
    add(
      'parties',
      <div className="doc-columns doc-parties">
        {parties.map(({ label, lines }) => (
          <div key={label}>
            <p className="doc-label">{label}</p>
            {lines.map((line, index) => (
              <p key={index} className={index === 0 ? 'doc-strong' : undefined}>
                {line}
              </p>
            ))}
          </div>
        ))}
      </div>,
    );
  }

  if (quote.sections.length > 0) {
    addHeading('items', t('doc.items'));
    const hasSubtotals = quote.sections.length > 1;
    for (const section of quote.sections) {
      if (isFilled(section.title)) {
        add(`section:${section.id}`, <h3 className="doc-section">{section.title}</h3>, {
          header: 'items',
          keepWithNext: true,
        });
      }
      section.lines.forEach((line, index) => {
        addLine(line, 'items', hasSubtotals && index === section.lines.length - 1);
      });
      if (hasSubtotals) {
        add(
          `section:${section.id}:total`,
          <div className="doc-section-total">
            <p>{t('doc.sectionTotal')}</p>
            <p>{money(section.net)}</p>
          </div>,
          { header: 'items' },
        );
      }
    }

    const hasDiscount = totals.discount > 0;
    const rows: { key: string; label: string; amount: number }[] = [
      ...(hasDiscount
        ? [
            { key: 'subtotal', label: t('doc.subtotal'), amount: totals.subtotal },
            {
              key: 'discount',
              label:
                totals.discountRateBps === null
                  ? t('doc.discount')
                  : t('doc.discountRate', { rate: formatRate(totals.discountRateBps) }),
              amount: -totals.discount,
            },
          ]
        : []),
      { key: 'net', label: t('doc.netTotal'), amount: totals.netTotal },
      ...totals.taxes.map((tax) => ({
        key: `tax-${tax.rateBps}`,
        label: t('doc.tax', { rate: formatRate(tax.rateBps) }),
        amount: tax.amount,
      })),
      ...(totals.withholding
        ? [
            { key: 'grand', label: t('doc.grandTotal'), amount: totals.grandTotal },
            {
              key: 'withholding',
              label: t('doc.withholding', { rate: formatRate(totals.withholding.rateBps) }),
              amount: -totals.withholding.amount,
            },
          ]
        : []),
    ];
    addSpacer('totals');
    for (const { key, label, amount } of rows) {
      add(
        `total-${key}`,
        <div className="doc-total">
          <p>{label}</p>
          <p>{money(amount)}</p>
        </div>,
        { keepWithNext: totals.taxes.length <= MAX_TAXES_KEPT_TOGETHER },
      );
    }
    add(
      'total-payable',
      <div className="doc-total doc-payable">
        <p>{t(totals.withholding ? 'doc.payable' : 'doc.grandTotal')}</p>
        <p>{money(totals.payable)}</p>
      </div>,
    );
  }

  if (quote.optionalLines.length > 0) {
    addHeading('optional', t('doc.optional'), t('doc.optional.note'));
    for (const line of quote.optionalLines) addLine(line, 'optional', false, line.sectionTitle);
  }

  if (timeline.milestones.length > 0) {
    addHeading(
      'timeline',
      t('doc.timeline'),
      timeline.skipWeekends ? t('doc.timeline.workingDays') : undefined,
    );
    for (const milestone of timeline.milestones) {
      const key = `milestone:${milestone.id}`;
      const hasDescription = isFilled(milestone.description);
      const hasDetails = hasDescription || milestone.deliverables.length > 0;
      add(key, <MilestoneRow milestone={milestone} totalDays={timeline.totalDays} i18n={i18n} />, {
        header: 'timeline',
        keepWithNext: hasDetails,
      });
      if (hasDescription) {
        blocks.push({
          kind: 'text',
          key: `${key}:description`,
          text: milestone.description.trimEnd(),
          className: 'doc-text doc-description',
          header: 'timeline',
        });
      }
      milestone.deliverables.forEach((deliverable, index) => {
        add(`${key}:${index}`, <p className="doc-deliverable">{deliverable}</p>, {
          header: 'timeline',
        });
      });
      if (hasDetails) addSpacer(key);
    }
  }

  if (quote.paymentStages.length > 0) {
    addHeading('payment', t('doc.payment'));
    quote.paymentStages.forEach((stage, index) => {
      add(
        `stage:${stage.id}`,
        <div className="doc-row doc-payment doc-ruled">
          <p className="doc-strong">
            {isFilled(stage.label) ? stage.label : t('doc.stage', { number: index + 1 })}
          </p>
          <p>{formatDue(stage.due, i18n)}</p>
          <p>{formatRate(stage.shareBps)}</p>
          <p>{money(stage.amount)}</p>
        </div>,
        { header: 'payment' },
      );
    });
  }

  addText('notes', t('doc.notes'), quote.notes);
  addText('terms', t('doc.terms'), quote.terms);

  if (quote.showSignatureBlock) {
    addHeading('signature', t('doc.signature'));
    add(
      'signature:fields',
      <div className="doc-columns doc-signature">
        <SignatureParty label={t('doc.sender')} party={quote.sender} i18n={i18n} />
        <SignatureParty label={t('doc.client')} party={quote.client} i18n={i18n} />
      </div>,
    );
  }

  const itemsHeader = (
    <div className="doc-row doc-items doc-table-header">
      <p>{t('doc.column.item')}</p>
      <p>{t('doc.column.quantity')}</p>
      <p>{t('doc.column.unitPrice')}</p>
      <p>{t('doc.column.tax')}</p>
      <p>{t('doc.column.amount')}</p>
    </div>
  );
  const { startDate, endDate, totalDays } = timeline;
  return {
    blocks,
    headers: {
      items: itemsHeader,
      optional: itemsHeader,
      payment: (
        <div className="doc-row doc-payment doc-table-header">
          <p>{t('doc.column.stage')}</p>
          <p>{t('doc.column.due')}</p>
          <p>{t('doc.column.share')}</p>
          <p>{t('doc.column.amountDue')}</p>
        </div>
      ),
      timeline: (
        <div className="doc-row doc-timeline doc-table-header">
          <p>{t('doc.column.milestone')}</p>
          <div className="doc-scale">
            <p>{startDate === null ? t('doc.day', { day: 1 }) : formatDate(startDate)}</p>
            <p>{endDate === null ? t('doc.day', { day: totalDays }) : formatDate(endDate)}</p>
          </div>
        </div>
      ),
    },
  };
}
