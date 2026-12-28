/** The reports as tables: which columns there are, and what they are called. */
import { paymentName } from '../../document/text';
import {
  amountCell,
  EMPTY_CELL,
  identifierCell,
  numberCell,
  textCell,
  type Cell,
} from '../../domain/csv';
import { toLocalIsoDate } from '../../domain/dates';
import { formatQuoteNumber } from '../../domain/numbering';
import { QUANTITY_SCALE, type Quote } from '../../domain/quote';
import type { LedgerRow, ProfitReportRow, QuoteReportRow } from '../../domain/reports';
import type { I18n, MessageKey } from '../../i18n';
import { OUTCOMES } from '../overview/figures';

type Column<T> = [heading: MessageKey, cell: (row: T, i18n: I18n) => Cell];

const optional = <T>(value: T | null, cell: (value: T) => Cell) =>
  value === null ? EMPTY_CELL : cell(value);
const HUNDREDTHS = 2;
const hours = (milli: number) =>
  numberCell(Math.round((milli * 10 ** HUNDREDTHS) / QUANTITY_SCALE), HUNDREDTHS);
const day = (time: string) => textCell(toLocalIsoDate(new Date(time)));
/** `null` where there is no revenue to compare with. */
const percent = (ratio: number | null) =>
  optional(ratio, (value) => numberCell(Math.round(value * 10_000), HUNDREDTHS));

const numberColumn: Column<{ quote: Quote }> = [
  'report.column.number',
  ({ quote }) => textCell(formatQuoteNumber(quote)),
];
const titleColumn: Column<{ quote: Quote }> = [
  'editor.title',
  ({ quote }) => textCell(quote.title),
];
const clientColumn: Column<{ quote: Quote }> = [
  'report.column.client',
  ({ quote: { client } }) => textCell(client.company.trim() || client.name),
];
const taxNumberColumn: Column<{ quote: Quote }> = [
  'party.taxNumber',
  ({ quote }) => identifierCell(quote.client.taxNumber),
];
const issuedColumn: Column<{ quote: Quote }> = [
  'editor.issueDate',
  ({ quote }) => textCell(quote.issueDate),
];

const QUOTE_COLUMNS: Column<QuoteReportRow>[] = [
  numberColumn,
  titleColumn,
  clientColumn,
  taxNumberColumn,
  ['quotes.column.status', ({ outcome }, { t }) => textCell(t(OUTCOMES[outcome]))],
  issuedColumn,
  ['editor.validUntil', ({ quote }) => textCell(quote.validUntil)],
  ['report.column.sentOn', ({ quote }) => optional(quote.sentAt, day)],
  ['report.column.decidedOn', ({ quote }) => optional(quote.decidedAt, day)],
  ['editor.currency', ({ quote }) => textCell(quote.currency)],
  ['report.column.net', ({ pricing }) => amountCell(pricing.netTotal)],
  ['detail.tax', ({ pricing }) => amountCell(pricing.taxTotal)],
  ['detail.withholding', ({ pricing }) => amountCell(pricing.withholding)],
  ['report.column.payable', ({ pricing }) => amountCell(pricing.payable)],
];

/** What was paid and what is left are in columns of their own, so that no sum mixes them. */
const LEDGER_COLUMNS: Column<LedgerRow>[] = [
  ['report.column.date', ({ date }) => textCell(date)],
  [
    'report.column.kind',
    ({ payment }, { t }) => textCell(t(payment ? 'report.kind.payment' : 'report.kind.remaining')),
  ],
  numberColumn,
  titleColumn,
  clientColumn,
  taxNumberColumn,
  [
    'report.column.payment',
    ({ payment }, i18n) => optional(payment, (row) => textCell(paymentName(row, i18n))),
  ],
  ['editor.currency', ({ currency }) => textCell(currency)],
  ['report.column.received', (row) => (row.payment ? amountCell(row.amount) : EMPTY_CELL)],
  ['report.column.remaining', (row) => (row.payment ? EMPTY_CELL : amountCell(row.amount))],
];

/** Empty until something was noted: what it cost would only repeat the estimate. */
const actual =
  (cell: (row: ProfitReportRow) => Cell) =>
  (row: ProfitReportRow): Cell =>
    row.card.hasActuals ? cell(row) : EMPTY_CELL;

/** INTERNAL. */
const PROFIT_COLUMNS: Column<ProfitReportRow>[] = [
  numberColumn,
  titleColumn,
  clientColumn,
  issuedColumn,
  ['editor.currency', ({ card }) => textCell(card.currency)],
  ['margin.revenue', ({ card }) => amountCell(card.estimate.revenue)],
  ['report.column.estimatedCost', ({ card }) => amountCell(card.estimate.cost)],
  ['report.column.estimatedProfit', ({ card }) => amountCell(card.estimate.profit)],
  ['report.column.estimatedMargin', ({ card }) => percent(card.estimate.marginRatio)],
  ['report.column.actualCost', actual(({ card }) => amountCell(card.actual.cost))],
  ['report.column.actualProfit', actual(({ card }) => amountCell(card.actual.profit))],
  ['report.column.actualMargin', actual(({ card }) => percent(card.actual.marginRatio))],
  [
    'report.column.estimatedHours',
    ({ card }) => optional(card.time, ({ estimated }) => hours(estimated)),
  ],
  [
    'report.column.actualHours',
    ({ card }) => optional(card.time, ({ actual: spent }) => hours(spent)),
  ],
  [
    'report.column.deviation',
    ({ card }) => optional(card.time?.bps ?? null, (bps) => numberCell(bps, HUNDREDTHS)),
  ],
  ['report.column.allHours', actual(({ card }) => hours(card.spentMilli))],
  [
    'report.column.profitPerHour',
    actual(({ card }) => optional(card.perHour, ({ profit }) => amountCell(profit))),
  ],
  ['job.completedOn', ({ completedOn }) => optional(completedOn, textCell)],
  ['report.column.missingCosts', ({ card }) => numberCell(card.itemIdsMissingCost.length, 0)],
  [
    'report.column.missingTimes',
    actual(({ card }) => numberCell(card.itemIdsMissingTime.length, 0)),
  ],
  [
    'report.column.foreignCosts',
    ({ card }, { t }) => (card.hasForeignCosts ? textCell(t('report.yes')) : EMPTY_CELL),
  ],
];

const toTable =
  <T>(columns: Column<T>[]) =>
  (rows: readonly T[], i18n: I18n): Cell[][] => [
    columns.map(([heading]) => textCell(i18n.t(heading))),
    ...rows.map((row) => columns.map(([, cell]) => cell(row, i18n))),
  ];

export const quoteTable = toTable(QUOTE_COLUMNS);
export const ledgerTable = toTable(LEDGER_COLUMNS);
export const profitTable = toTable(PROFIT_COLUMNS);
