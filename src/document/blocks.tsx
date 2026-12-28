/**
 * Turns a `ClientQuote` into the flat list of blocks that `paginate` distributes over pages.
 *
 * Blocks must not have outer margins (they would be missing from the measured height), and color
 * is applied through text and borders only, which print even with background graphics turned off.
 */
import type { CSSProperties, ReactNode } from 'react';
import type {
  ClientBankAccount,
  ClientLine,
  ClientPackages,
  ClientQuote,
  ClientTotals,
} from '../domain/client-quote';
import { sum } from '../domain/money';
import { formatQuoteNumber } from '../domain/numbering';
import { createI18n, type I18n } from '../i18n';
import {
  bankRows,
  formatDue,
  formatPeriod,
  isFilled,
  packageName,
  partyLines,
  paymentName,
} from './text';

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

export type TableHeader = 'items' | 'optional' | 'payment' | 'timeline' | 'summary' | 'packages';

export interface DocumentContent {
  blocks: DocumentBlock[];
  /** Of the tables that the document can have. */
  headers: Partial<Record<TableHeader, ReactNode>>;
}

type ClientParty = ClientQuote['sender'];
type Milestone = ClientQuote['timeline']['milestones'][number];

/** Totals stay on one page, unless there are so many tax rates that this could not work. */
const MAX_TAXES_KEPT_TOGETHER = 10;

interface DocumentHeaderProps {
  sender: ClientParty;
  brand: ClientQuote['brand'];
  title: string;
  meta: [label: string, value: string][];
}

export function DocumentHeader({ sender, brand, title: text, meta }: DocumentHeaderProps) {
  const name = sender.company || sender.name;
  const logo =
    brand.logoDataUrl === null ? (
      <p className="doc-wordmark">{name}</p>
    ) : (
      <img className="doc-logo" src={brand.logoDataUrl} alt={name} />
    );
  const details = (
    <dl className="doc-meta">
      {meta.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
  const title = <h1 className="doc-title">{text}</h1>;
  // Placed by order in the page, not with CSS, so that the PDF reads in the order it looks.
  if (brand.design === 'minimal') {
    return (
      <div className="doc-header">
        {logo}
        {title}
        {details}
      </div>
    );
  }
  return (
    <div className="doc-header">
      <div className="doc-header-top">
        {logo}
        {details}
      </div>
      {title}
    </div>
  );
}

/** Sender and client next to each other; `null` when nothing is known about either. */
export function partyColumns(
  { sender, client }: Pick<ClientQuote, 'sender' | 'client'>,
  i18n: I18n,
): ReactNode {
  const parties = [
    { label: i18n.t('doc.sender'), lines: partyLines(sender, i18n) },
    { label: i18n.t('doc.client'), lines: partyLines(client, i18n) },
  ].filter(({ lines }) => lines.length > 0);
  if (parties.length === 0) return null;
  return (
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
    </div>
  );
}

export function BankDetails({ account, i18n }: { account: ClientBankAccount; i18n: I18n }) {
  return (
    <dl className="doc-bank">
      {bankRows(account, i18n).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const ITEM_COLUMNS = 5;

interface WideCellProps {
  columns?: number;
  children: ReactNode;
}

/** A table row with a single cell, for what stands between the lines. */
export function WideCell({ columns = ITEM_COLUMNS, children }: WideCellProps) {
  return (
    <div role="row">
      <div role="cell" aria-colspan={columns}>
        {children}
      </div>
    </div>
  );
}

function LineRow({ line, note, quote, i18n }: LineRowProps) {
  const { t, formatMoney, formatRate, formatQuantity } = i18n;
  return (
    <div role="row" className="doc-row doc-items doc-ruled">
      <div role="cell">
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
      <p role="cell">{formatQuantity(line.quantityMilli, line.unit)}</p>
      <p role="cell">{formatMoney(line.unitPrice, quote.currency)}</p>
      <p role="cell">{formatRate(line.taxRateBps)}</p>
      <p role="cell">{formatMoney(line.net, quote.currency)}</p>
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

interface SignaturePartyProps {
  label: string;
  party: ClientParty;
  /** Data URL. Stands on the line. */
  signature?: string | null;
  i18n: I18n;
}

function SignatureParty({ label, party, signature = null, i18n }: SignaturePartyProps) {
  const line = (
    <p className="doc-signature-line doc-signature-space">{i18n.t('doc.signature.sign')}</p>
  );
  return (
    <div>
      <p className="doc-label">{label}</p>
      <p className="doc-strong doc-signature-name">{party.company}</p>
      <p className="doc-signature-name">{party.name}</p>
      <p className="doc-signature-line">{i18n.t('doc.signature.date')}</p>
      {signature === null ? (
        line
      ) : (
        <div className="doc-signature-signed">
          <img
            className="doc-signature-image"
            src={signature}
            alt={i18n.t('doc.signature.image')}
          />
          {line}
        </div>
      )}
    </div>
  );
}

const packagesGrid = ({ tiers }: ClientPackages) =>
  `doc-row doc-packages doc-packages-${tiers.length}`;

function packagesHeader(packages: ClientPackages, i18n: I18n): ReactNode {
  const { t } = i18n;
  const { tiers, active, isAccepted } = packages;
  return (
    <div role="row" className={`${packagesGrid(packages)} doc-table-header`}>
      <p role="columnheader">{t('doc.column.item')}</p>
      {tiers.map((tier) => (
        <div role="columnheader" key={tier.id}>
          {(isAccepted ? tier.id === active.id : tier.isRecommended) && (
            <p className="doc-package-mark">
              {t(isAccepted ? 'doc.package.accepted' : 'doc.package.recommended')}
            </p>
          )}
          <p className="doc-package-name">{packageName(tier, i18n)}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * What each package contains and costs. In words and lines only: browsers do not print filled areas,
 * and a tick would come from another font on every computer.
 */
function comparePackages(
  packages: ClientPackages,
  { currency }: ClientQuote,
  i18n: I18n,
): DocumentBlock[] {
  const { t, formatMoney, formatQuantity, formatRate } = i18n;
  const { tiers, lines } = packages;
  const blocks: DocumentBlock[] = [];
  const add = (key: string, node: ReactNode, keepWithNext = false) => {
    blocks.push({ kind: 'node', key: `compare:${key}`, node, header: 'packages', keepWithNext });
  };
  const hasSections = new Set(lines.map(({ sectionId }) => sectionId)).size > 1;
  lines.forEach((line, index) => {
    const isFirst = line.sectionId !== lines[index - 1]?.sectionId;
    if (hasSections && isFirst && isFilled(line.sectionTitle)) {
      add(
        `section:${line.sectionId}`,
        <WideCell columns={tiers.length + 1}>
          <h3 className="doc-section">{line.sectionTitle}</h3>
        </WideCell>,
        true,
      );
    }
    const role = line.inclusion === 'optional' ? 'optional' : 'included';
    add(
      `line:${line.id}`,
      <div role="row" className={`${packagesGrid(packages)} doc-ruled`}>
        <div role="cell">
          <p className="doc-strong">{isFilled(line.title) ? line.title : t('doc.untitledItem')}</p>
          <p className="doc-small">
            {`${formatQuantity(line.quantityMilli, line.unit)} · ${formatMoney(line.net, currency)}`}
          </p>
        </div>
        {tiers.map(({ id }) => (
          <p role="cell" key={id}>
            {line.packageIds.includes(id) ? t(`doc.package.${role}`) : '–'}
          </p>
        ))}
      </div>,
    );
  });

  const addTotal = (key: string, label: string, amountOf: (totals: ClientTotals) => number) => {
    const isLast = key === 'payable';
    add(
      key,
      <div
        role="row"
        className={`${packagesGrid(packages)} ${isLast ? 'doc-packages-payable' : 'doc-ruled'}`}
      >
        <p role="cell">{label}</p>
        {tiers.map(({ id, totals }) => (
          <p role="cell" key={id}>
            {formatMoney(amountOf(totals), currency)}
          </p>
        ))}
      </div>,
      !isLast,
    );
  };
  const { withholding } = packages.active.totals;
  if (tiers.some(({ totals }) => totals.discount > 0)) {
    addTotal('discount', t('doc.discount'), (totals) => -totals.discount);
  }
  addTotal('net', t('doc.netTotal'), (totals) => totals.netTotal);
  addTotal('tax', t('doc.taxes'), (totals) => sum(totals.taxes.map(({ amount }) => amount)));
  if (withholding) {
    addTotal(
      'withholding',
      t('doc.withholding', { rate: formatRate(withholding.rateBps) }),
      (totals) => -(totals.withholding?.amount ?? 0),
    );
  }
  const total = t(withholding ? 'doc.payable' : 'doc.grandTotal');
  addTotal('payable', total, (totals) => totals.payable);
  return blocks;
}

export function buildDocument(quote: ClientQuote): DocumentContent {
  const i18n = createI18n(quote.language);
  const { t, formatMoney, formatRate, formatDate } = i18n;
  const money = (amount: number) => formatMoney(amount, quote.currency);
  const { totals, timeline, packages } = quote;
  const activeName = packages && packageName(packages.active, i18n);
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

  add(
    'header',
    <DocumentHeader
      sender={quote.sender}
      brand={quote.brand}
      title={isFilled(quote.title) ? quote.title : t('doc.untitled')}
      meta={[
        [t('doc.number'), formatQuoteNumber(quote)],
        [t('doc.issueDate'), formatDate(quote.issueDate)],
        [t('doc.validUntil'), formatDate(quote.validUntil)],
      ]}
    />,
  );
  const parties = partyColumns(quote, i18n);
  if (parties) add('parties', parties);

  if (packages && packages.lines.length > 0) {
    addHeading('packages', t('doc.packages'));
    for (const tier of packages.tiers.filter(({ description }) => isFilled(description))) {
      const key = `package:${tier.id}`;
      add(key, <p className="doc-strong">{packageName(tier, i18n)}</p>, { keepWithNext: true });
      blocks.push({
        kind: 'text',
        key: `${key}:description`,
        text: tier.description.trimEnd(),
        className: 'doc-text doc-description',
      });
      addSpacer(key);
    }
    blocks.push(...comparePackages(packages, quote, i18n));
  }

  if (quote.sections.length > 0) {
    addHeading(
      'items',
      activeName === null ? t('doc.items') : t('doc.items.package', { name: activeName }),
    );
    const hasSubtotals = quote.sections.length > 1;
    for (const section of quote.sections) {
      if (isFilled(section.title)) {
        add(
          `section:${section.id}`,
          <WideCell>
            <h3 className="doc-section">{section.title}</h3>
          </WideCell>,
          {
            header: 'items',
            keepWithNext: true,
          },
        );
      }
      section.lines.forEach((line, index) => {
        addLine(line, 'items', hasSubtotals && index === section.lines.length - 1);
      });
      if (hasSubtotals) {
        add(
          `section:${section.id}:total`,
          <div role="row" className="doc-section-total">
            <p role="cell" aria-colspan={ITEM_COLUMNS - 1}>
              {t('doc.sectionTotal')}
            </p>
            <p role="cell">{money(section.net)}</p>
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

  if (packages) {
    const others = packages.lines.filter(({ packageIds }) => {
      return !packageIds.includes(packages.active.id);
    });
    if (others.length > 0) {
      addHeading('others', t('doc.others'), t('doc.others.note', { name: activeName ?? '' }));
    }
    for (const line of others) {
      const names = packages.tiers
        .filter(({ id }) => line.packageIds.includes(id))
        .map((tier) => packageName(tier, i18n));
      const role = line.inclusion === 'optional' ? ` · ${t('doc.package.optional')}` : '';
      addLine(line, 'optional', false, names.join(', ') + role);
    }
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
    addHeading(
      'payment',
      t('doc.payment'),
      activeName === null ? undefined : t('doc.payment.package', { name: activeName }),
    );
    quote.paymentStages.forEach((stage, index) => {
      add(
        `stage:${stage.id}`,
        <div role="row" className="doc-row doc-payment doc-ruled">
          <p role="cell" className="doc-strong">
            {paymentName({ kind: 'stage', position: index + 1, label: stage.label }, i18n)}
          </p>
          <p role="cell">{formatDue(stage.due, i18n)}</p>
          <p role="cell">{formatRate(stage.shareBps)}</p>
          <p role="cell">{money(stage.amount)}</p>
        </div>,
        { header: 'payment' },
      );
    });
  }

  if (quote.bank) {
    addHeading('bank', t('doc.bank'));
    add('bank:details', <BankDetails account={quote.bank} i18n={i18n} />);
  }

  addText('notes', t('doc.notes'), quote.notes);
  addText('terms', t('doc.terms'), quote.terms);

  if (quote.showSignatureBlock) {
    addHeading('signature', t('doc.signature'));
    add(
      'signature:fields',
      <div
        className={`doc-columns doc-signature${quote.signatureDataUrl === null ? '' : ' doc-signed'}`}
      >
        <SignatureParty
          label={t('doc.sender')}
          party={quote.sender}
          signature={quote.signatureDataUrl}
          i18n={i18n}
        />
        <SignatureParty label={t('doc.client')} party={quote.client} i18n={i18n} />
      </div>,
    );
  }

  const itemsHeader = (
    <div role="row" className="doc-row doc-items doc-table-header">
      <p role="columnheader">{t('doc.column.item')}</p>
      <p role="columnheader">{t('doc.column.quantity')}</p>
      <p role="columnheader">{t('doc.column.unitPrice')}</p>
      <p role="columnheader">{t('doc.column.tax')}</p>
      <p role="columnheader">{t('doc.column.amount')}</p>
    </div>
  );
  const { startDate, endDate, totalDays } = timeline;
  return {
    blocks,
    headers: {
      ...(packages && { packages: packagesHeader(packages, i18n) }),
      items: itemsHeader,
      optional: itemsHeader,
      payment: (
        <div role="row" className="doc-row doc-payment doc-table-header">
          <p role="columnheader">{t('doc.column.stage')}</p>
          <p role="columnheader">{t('doc.column.due')}</p>
          <p role="columnheader">{t('doc.column.share')}</p>
          <p role="columnheader">{t('doc.column.amountDue')}</p>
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
