/**
 * What the client can work with in the file: other optional lines, and the totals that follow.
 * Runs in the app, to write the file, and again inside the file. Keep it free of heavy imports.
 */
import type { ClientQuote } from '../domain/client-quote';
import { sum } from '../domain/money';
import { computePaymentPlan } from '../domain/payment-plan';
import { encodeReply, type Decision } from '../domain/reply-code';
import { computeTotals, type Totals } from '../domain/totals';
import { createFormat, fillMessage, type MessageParams } from '../i18n/format';

/** Messages the file needs after it was written. */
export const LABEL_KEYS = [
  'doc.discount',
  'doc.discountRate',
  'doc.netTotal',
  'doc.tax',
  'doc.grandTotal',
  'doc.withholding',
  'doc.payable',
  'doc.number',
  'file.scope',
  'file.chosen',
  'file.notChosen',
  'file.chosenTotal',
  'file.none',
  'file.summary.title',
  'file.summary.draft',
  'file.copied',
  'file.copyFailed',
  'file.reply.copied',
  'file.reply.missing',
  'file.reply.answer',
  'file.reply.accept',
  'file.reply.change',
  'file.reply.code',
  'file.package',
] as const;
type LabelKey = (typeof LABEL_KEYS)[number];

/** Stored in the file as JSON. Contains nothing that the client cannot read on the page. */
export interface FileData {
  language: ClientQuote['language'];
  currency: ClientQuote['currency'];
  number: string;
  title: string;
  isDraft: boolean;
  /** Ties the reply code to this revision. `null` in drafts, which cannot be answered with one. */
  fingerprint: string | null;
  lines: {
    net: number;
    taxRateBps: number;
    /** Positions in `packages`; `null` when there are none. */
    tiers: number[] | null;
    option: { title: string; isSelected: boolean } | null;
  }[];
  /** `initial` is the one that the document is about. */
  packages: { names: string[]; initial: number } | null;
  discount: ClientQuote['basis']['discount'];
  withholding: { enabled: boolean; rateBps: number };
  shares: number[];
  labels: Record<LabelKey, string>;
}

export interface Outcome extends Totals {
  scopeNet: number;
  optionsNet: number;
  /** One amount per payment stage. */
  payments: number[];
}

export const initialTier = (data: FileData): number | null => data.packages?.initial ?? null;

const isIn = ({ tiers }: FileData['lines'][number], tier: number | null) =>
  tier === null || tiers === null || tiers.includes(tier);

/**
 * `chosen` holds positions in `data.lines`, `tier` one in `data.packages`. What is chosen outside
 * the package does not count, so that it is still there when the client goes back.
 */
export function calculate(
  data: FileData,
  chosen: ReadonlySet<number>,
  tier = initialTier(data),
): Outcome {
  const lines = data.lines.filter(
    (line, index) => isIn(line, tier) && (!line.option || chosen.has(index)),
  );
  const options = lines.filter((line) => line.option);
  const totals = computeTotals({
    lines,
    discount: data.discount,
    withholding: data.withholding,
  });
  const optionsNet = sum(options.map((line) => line.net));
  const stages = data.shares.map((shareBps, index) => ({ id: String(index), shareBps }));
  return {
    ...totals,
    optionsNet,
    scopeNet: totals.subtotal - optionsNet,
    payments: computePaymentPlan(stages, totals.payable).stages.map((stage) => stage.amount),
  };
}

export const initialChoice = (data: FileData): Set<number> =>
  new Set(data.lines.flatMap((line, index) => (line.option?.isSelected ? [index] : [])));

export interface TotalRow {
  label: string;
  value: string;
}

/** The last row is the amount payable. */
export function totalRows(data: FileData, outcome: Outcome, tier = initialTier(data)): TotalRow[] {
  const { formatMoney, formatRate } = createFormat(data.language);
  const say = (key: LabelKey, params?: MessageParams) => fillMessage(data.labels[key], params);
  const row = (label: string, amount: number): TotalRow => ({
    label,
    value: formatMoney(amount, data.currency),
  });
  return [
    ...(data.lines.some((line) => line.option && isIn(line, tier))
      ? [row(say('file.scope'), outcome.scopeNet), row(say('file.chosenTotal'), outcome.optionsNet)]
      : []),
    ...(outcome.quoteDiscount > 0
      ? [
          row(
            data.discount?.kind === 'percent'
              ? say('doc.discountRate', { rate: formatRate(data.discount.rateBps) })
              : say('doc.discount'),
            -outcome.quoteDiscount,
          ),
        ]
      : []),
    row(say('doc.netTotal'), outcome.netTotal),
    ...outcome.taxes.map((tax) =>
      row(say('doc.tax', { rate: formatRate(tax.rateBps) }), tax.amount),
    ),
    ...(data.withholding.enabled
      ? [
          row(say('doc.grandTotal'), outcome.grandTotal),
          row(
            say('doc.withholding', { rate: formatRate(data.withholding.rateBps) }),
            -outcome.withholding,
          ),
        ]
      : []),
    row(say(data.withholding.enabled ? 'doc.payable' : 'doc.grandTotal'), outcome.payable),
  ];
}

export function replyCode(
  data: FileData,
  chosen: ReadonlySet<number>,
  decision: Decision | null,
  tier = initialTier(data),
): string | null {
  if (data.fingerprint === null || decision === null) return null;
  return encodeReply({
    decision,
    packageIndex: tier,
    fingerprint: data.fingerprint,
    chosen: data.lines.flatMap((line, index) =>
      line.option ? [chosen.has(index) && isIn(line, tier)] : [],
    ),
  });
}

/** Plain text for the client to send back. With a decision it ends in the reply code. */
export function summaryText(
  data: FileData,
  chosen: ReadonlySet<number>,
  decision: Decision | null = null,
  tier = initialTier(data),
): string {
  const { formatMoney } = createFormat(data.language);
  const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
  const list = (isChosen: boolean) => {
    const entries = data.lines.flatMap((line, index) =>
      line.option && isIn(line, tier) && chosen.has(index) === isChosen
        ? [`- ${oneLine(line.option.title)} (${formatMoney(line.net, data.currency)})`]
        : [],
    );
    return entries.length > 0 ? entries : [`- ${data.labels['file.none']}`];
  };
  const code = replyCode(data, chosen, decision, tier);
  return [
    `${data.labels['file.summary.title']}: ${oneLine(data.title)}`,
    `${data.labels['doc.number']}: ${oneLine(data.number)}`,
    ...(data.isDraft ? [data.labels['file.summary.draft']] : []),
    ...(code !== null && decision
      ? [`${data.labels['file.reply.answer']}: ${data.labels[`file.reply.${decision}`]}`]
      : []),
    ...(tier === null
      ? []
      : [`${data.labels['file.package']}: ${oneLine(data.packages?.names[tier] ?? '')}`]),
    '',
    ...(data.lines.some((line) => line.option && isIn(line, tier))
      ? [
          `${data.labels['file.chosen']}:`,
          ...list(true),
          '',
          `${data.labels['file.notChosen']}:`,
          ...list(false),
          '',
        ]
      : []),
    ...totalRows(data, calculate(data, chosen, tier), tier).map(
      ({ label, value }) => `${label}: ${value}`,
    ),
    ...(code === null ? [] : ['', `${data.labels['file.reply.code']}: ${code}`]),
  ].join('\n');
}
