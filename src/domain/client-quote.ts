/**
 * The only shape the client-facing document (preview and PDF) may render.
 *
 * Every field is copied by name. Never spread a `LineItem` or `Quote` in here: a new internal
 * field would silently become visible to the client.
 */
import { isUsableAccount } from './bank';
import { zip } from './money';
import { activePackageId, activeSections, isInPackage, withPackage } from './packages';
import { computePaymentPlan } from './payment-plan';
import { computePricing, isCounted, priceLine, type PricedLine, type Pricing } from './pricing';
import type {
  BankAccount,
  Brand,
  Currency,
  Discount,
  Language,
  LineItem,
  Party,
  PaymentStage,
  Quote,
} from './quote';
import { computeTimeline } from './schedule';
import type { TaxLine } from './totals';

export interface ClientLine {
  id: string;
  title: string;
  description: string;
  unit: LineItem['unit'];
  quantityMilli: number;
  unitPrice: number;
  taxRateBps: number;
  /** Set only for percentage discounts, so the document can print "-10%". */
  discountRateBps: number | null;
  discount: number;
  net: number;
}

export type ClientPaymentDue =
  | { kind: 'acceptance' }
  | { kind: 'milestone'; milestoneTitle: string }
  | { kind: 'date'; date: string };

export interface ClientBankAccount {
  holder: string;
  bankName: string;
  iban: string;
  swift: string;
}

export interface ClientTotals {
  subtotal: number;
  discountRateBps: number | null;
  discount: number;
  netTotal: number;
  taxes: TaxLine[];
  grandTotal: number;
  /** `null` when withholding is off. */
  withholding: { rateBps: number; amount: number } | null;
  payable: number;
}

export interface ClientPackage {
  id: string;
  /** 1-based, to name a package without a name. */
  position: number;
  name: string;
  description: string;
  isRecommended: boolean;
  totals: ClientTotals;
}

export type PackageLine = ClientLine & {
  sectionId: string;
  sectionTitle: string;
  inclusion: LineItem['inclusion'];
  packageIds: string[];
};

export interface ClientPackages {
  /** The one that everything else in the quote is about: its lines, totals and payments. */
  active: ClientPackage;
  /** Whether the client took it, or the author suggests it. */
  isAccepted: boolean;
  tiers: ClientPackage[];
  /** The lines of all packages in document order. One that is in none is not offered. */
  lines: PackageLine[];
}

export interface ClientQuote {
  /** Drafts are marked as such on every page. */
  isDraft: boolean;
  number: string;
  revision: number;
  title: string;
  language: Language;
  currency: Currency;
  issueDate: string;
  validUntil: string;
  sender: Party;
  client: Party;
  brand: Brand;
  /** Sections without any counted line are left out. */
  sections: { id: string; title: string; lines: ClientLine[]; net: number }[];
  /** Offered but not selected; not part of `totals`. */
  optionalLines: (ClientLine & { sectionId: string; sectionTitle: string })[];
  totals: ClientTotals;
  /** `null` in a quote with a single scope. */
  packages: ClientPackages | null;
  /**
   * What the totals are made of, to work them out again when the client chooses other optional
   * lines. All lines in document order, which decides who gets a rounding difference.
   */
  basis: {
    lines: {
      id: string;
      net: number;
      taxRateBps: number;
      isOptional: boolean;
      isSelected: boolean;
    }[];
    discount: Discount | null;
  };
  paymentStages: {
    id: string;
    label: string;
    shareBps: number;
    amount: number;
    due: ClientPaymentDue;
  }[];
  timeline: {
    totalDays: number;
    startDate: string | null;
    endDate: string | null;
    skipWeekends: boolean;
    milestones: {
      id: string;
      title: string;
      description: string;
      deliverables: string[];
      startDay: number;
      endDay: number;
      startDate: string | null;
      endDate: string | null;
    }[];
  };
  notes: string;
  terms: string;
  showSignatureBlock: boolean;
  /**
   * Of the sender, for the A4 document and nothing else: not the HTML file, the presentation or the
   * fingerprint. `null` without a signature block.
   */
  signatureDataUrl: string | null;
  /** `null` unless the author wants it in the quote. */
  bank: ClientBankAccount | null;
}

function toClientLine(item: LineItem, priced: PricedLine): ClientLine {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    unit: item.unit,
    quantityMilli: item.quantityMilli,
    unitPrice: item.unitPrice,
    taxRateBps: item.taxRateBps,
    discountRateBps: item.discount?.kind === 'percent' ? item.discount.rateBps : null,
    discount: priced.discount,
    net: priced.net,
  };
}

function toClientDue(due: PaymentStage['due'], quote: Quote): ClientPaymentDue {
  switch (due.kind) {
    case 'acceptance':
      return { kind: 'acceptance' };
    case 'date':
      return { kind: 'date', date: due.date };
    case 'milestone': {
      const milestone = quote.schedule.milestones.find(({ id }) => id === due.milestoneId);
      return { kind: 'milestone', milestoneTitle: milestone?.title ?? '' };
    }
  }
}

function toClientDiscount(discount: Discount | null): Discount | null {
  if (!discount) return null;
  return discount.kind === 'percent'
    ? { kind: 'percent', rateBps: discount.rateBps }
    : { kind: 'amount', amount: discount.amount };
}

function toClientBank(account: BankAccount | null): ClientBankAccount | null {
  if (!isUsableAccount(account)) return null;
  const { holder, bankName, iban, swift } = account;
  return { holder, bankName, iban, swift };
}

const toClientTotals = (quote: Quote, pricing: Pricing): ClientTotals => ({
  subtotal: pricing.subtotal,
  discountRateBps: quote.discount?.kind === 'percent' ? quote.discount.rateBps : null,
  discount: pricing.quoteDiscount,
  netTotal: pricing.netTotal,
  taxes: pricing.taxes,
  grandTotal: pricing.grandTotal,
  withholding: quote.withholding.enabled
    ? { rateBps: quote.withholding.rateBps, amount: pricing.withholding }
    : null,
  payable: pricing.payable,
});

function toClientPackages(quote: Quote): ClientPackages | null {
  if (!quote.packages) return null;
  const { recommendedId } = quote.packages;
  const tiers = quote.packages.tiers.map(({ id, name, description }, index) => ({
    id,
    position: index + 1,
    name,
    description,
    isRecommended: id === recommendedId,
    totals: toClientTotals(quote, computePricing(withPackage(quote, id))),
  }));
  const active = tiers.find(({ id }) => id === activePackageId(quote));
  if (!active) throw new Error('This package does not exist');
  return {
    active,
    isAccepted: quote.acceptedPackageId !== null,
    tiers,
    lines: quote.sections
      .flatMap((section) =>
        section.items.map((item) => ({
          ...toClientLine(item, priceLine(item)),
          sectionId: section.id,
          sectionTitle: section.title,
          inclusion: item.inclusion,
          packageIds: tiers.map(({ id }) => id).filter((id) => isInPackage(item, id)),
        })),
      )
      .filter(({ packageIds }) => packageIds.length > 0),
  };
}

/** Whether the document has the signature of the sender in it. */
export const hasSignature = (quote: Pick<Quote, 'showSignatureBlock' | 'signatureDataUrl'>) =>
  quote.showSignatureBlock && quote.signatureDataUrl !== null;

export function toClientQuote(quote: Quote): ClientQuote {
  const pricing = computePricing(quote);
  const offered = activeSections(quote);
  const plan = computePaymentPlan(quote.paymentStages, pricing.payable);
  const timeline = computeTimeline(quote.schedule);

  const countedLines = new Map(pricing.lines.map((line) => [line.itemId, line]));
  const optionalLines = new Map(pricing.optionalLines.map((line) => [line.itemId, line]));
  const pickLines = (items: readonly LineItem[], priced: ReadonlyMap<string, PricedLine>) =>
    items.flatMap((item) => {
      const line = priced.get(item.id);
      return line ? [toClientLine(item, line)] : [];
    });

  return {
    isDraft: quote.status === 'draft',
    number: quote.number,
    revision: quote.revision,
    title: quote.title,
    language: quote.language,
    currency: quote.currency,
    issueDate: quote.issueDate,
    validUntil: quote.validUntil,
    sender: quote.sender,
    client: quote.client,
    brand: quote.brand,
    sections: zip(offered, pricing.sectionTotals)
      .map(([section, total]) => ({
        id: section.id,
        title: section.title,
        lines: pickLines(section.items, countedLines),
        net: total.net,
      }))
      .filter((section) => section.lines.length > 0),
    optionalLines: offered.flatMap((section) =>
      pickLines(section.items, optionalLines).map((line) => ({
        ...line,
        sectionId: section.id,
        sectionTitle: section.title,
      })),
    ),
    totals: toClientTotals(quote, pricing),
    packages: toClientPackages(quote),
    basis: {
      lines: offered
        .flatMap((section) => section.items)
        .map((item) => ({
          id: item.id,
          net: (countedLines.get(item.id) ?? optionalLines.get(item.id))?.net ?? 0,
          taxRateBps: item.taxRateBps,
          isOptional: item.inclusion !== 'included',
          isSelected: isCounted(item),
        })),
      discount: toClientDiscount(quote.discount),
    },
    paymentStages: zip(quote.paymentStages, plan.stages).map(([stage, { amount }]) => ({
      id: stage.id,
      label: stage.label,
      shareBps: stage.shareBps,
      amount,
      due: toClientDue(stage.due, quote),
    })),
    timeline: {
      totalDays: timeline.totalDays,
      startDate: timeline.startDate,
      endDate: timeline.endDate,
      skipWeekends: quote.schedule.skipWeekends,
      milestones: zip(quote.schedule.milestones, timeline.milestones).map(
        ([milestone, placed]) => ({
          id: milestone.id,
          title: milestone.title,
          description: milestone.description,
          deliverables: milestone.deliverables.filter((deliverable) => deliverable.trim() !== ''),
          startDay: placed.startDay,
          endDay: placed.endDay,
          startDate: placed.startDate,
          endDate: placed.endDate,
        }),
      ),
    },
    notes: quote.notes,
    terms: quote.terms,
    showSignatureBlock: quote.showSignatureBlock,
    signatureDataUrl: hasSignature(quote) ? quote.signatureDataUrl : null,
    bank: toClientBank(quote.bank),
  };
}
