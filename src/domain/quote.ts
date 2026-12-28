/**
 * The persisted quote model. Everything numeric is an integer:
 *
 * - money is in minor units (kuruş, cent, penny): 1050 = 10.50
 * - quantities are in thousandths:                1500 = 1.5 hours
 * - rates are in basis points:                    2000 = 20%
 */
import { z } from 'zod';
import { mulDivRound } from './money';
import { FULL_RATE_BPS, QUANTITY_SCALE } from './units';

/** Raise this together with a new step in `migrate.ts`. */
export const SCHEMA_VERSION = 4;

export { FULL_RATE_BPS, QUANTITY_SCALE };

/**
 * Upper bounds keep every total of a valid quote within safe integers:
 * 40 sections x 50 items x MAX_LINE_AMOUNT, doubled by a 100% tax, is 4e15 < 2^53.
 */
export const MAX_LINE_AMOUNT = 1_000_000_000_000;
export const LIMITS = {
  sections: 40,
  itemsPerSection: 50,
  unitAmount: 10_000_000_000,
  quantityMilli: 100_000_000,
  scheduleDays: 1_825,
  milestones: 50,
  deliverables: 50,
  paymentStages: 24,
  packages: 3,
  shortText: 300,
  addressText: 1_000,
  longText: 10_000,
} as const;

/** Uploaded logos are downscaled before saving; this is the hard limit on the stored result. */
export const MAX_LOGO_DATA_URL_LENGTH = 400_000;
/** A signature is copied into every quote that shows it. */
export const MAX_SIGNATURE_DATA_URL_LENGTH = 150_000;

export const idSchema = z.string().min(1).max(64);
export const shortTextSchema = z.string().max(LIMITS.shortText);
const id = idSchema;
const shortText = shortTextSchema;
export const longTextSchema = z.string().max(LIMITS.longText);
export const quoteNumberSchema = z.string().min(1).max(50);
export const isoDateSchema = z.iso.date();
export const rateBpsSchema = z.int().min(0).max(FULL_RATE_BPS);
export const unitAmountSchema = z.int().min(0).max(LIMITS.unitAmount);

export const currencySchema = z.enum(['TRY', 'USD', 'EUR', 'GBP']);
export const languageSchema = z.enum(['tr', 'en']);
export const statusSchema = z.enum(['draft', 'sent', 'approved', 'rejected']);
export const unitSchema = z.enum(['hour', 'day', 'fixed']);
/** The look of the A4 document. */
export const designSchema = z.enum(['classic', 'minimal', 'corporate']);

export const partySchema = z.object({
  name: shortText,
  company: shortText,
  email: shortText,
  phone: shortText,
  website: shortText,
  address: z.string().max(LIMITS.addressText),
  taxOffice: shortText,
  taxNumber: shortText,
});

/**
 * Where to pay. Apart from the `Party`, which is shown to clients as a whole. Mistyped numbers are
 * pointed out while typing; the schema accepts them, so that they never make a record unreadable.
 */
export const bankAccountSchema = z.object({
  holder: shortText,
  bankName: shortText,
  iban: shortText,
  swift: shortText,
});

/** Never SVG, which can contain scripts and load from other places. */
const imageDataUrl = (maxLength: number) =>
  z
    .string()
    .max(maxLength)
    .regex(/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i);
export const signatureDataUrlSchema = imageDataUrl(MAX_SIGNATURE_DATA_URL_LENGTH).nullable();

export const brandSchema = z.object({
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  logoDataUrl: imageDataUrl(MAX_LOGO_DATA_URL_LENGTH).nullable(),
  design: designSchema,
});

export const discountSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('percent'), rateBps: rateBpsSchema }),
  z.object({ kind: z.literal('amount'), amount: z.int().min(0) }),
]);

export const quantityMilliSchema = z.int().min(0).max(LIMITS.quantityMilli);

/** Shared by quote lines and the catalog, so that a catalog entry always fits into a quote. */
export const isWithinLineLimit = (item: {
  unitPrice: number;
  unitCost: number | null;
  quantityMilli: number;
}) =>
  mulDivRound(item.unitPrice, item.quantityMilli, QUANTITY_SCALE) <= MAX_LINE_AMOUNT &&
  mulDivRound(item.unitCost ?? 0, item.quantityMilli, QUANTITY_SCALE) <= MAX_LINE_AMOUNT;
export const LINE_LIMIT_ISSUE = { error: 'Line amount is too large', path: ['quantityMilli'] };

export const lineItemSchema = z
  .object({
    id,
    title: shortText,
    description: longTextSchema,
    /** For `fixed`, quantity is a piece count and the unit price is the price of one piece. */
    unit: unitSchema,
    quantityMilli: quantityMilliSchema,
    unitPrice: unitAmountSchema,
    taxRateBps: rateBpsSchema,
    discount: discountSchema.nullable(),
    /** `optional` lines are offered separately; `optional-selected` ones count towards the total. */
    inclusion: z.enum(['included', 'optional', 'optional-selected']),
    /** INTERNAL. Must never reach client-facing output. `null` means "not entered". */
    unitCost: unitAmountSchema.nullable(),
    /**
     * The packages the line belongs to; `null` stands for all, and for a quote without packages.
     * Added in v4: templates have no version of their own, and may still be without it.
     */
    packageIds: z.array(id).max(LIMITS.packages).nullable().default(null),
  })
  .refine(isWithinLineLimit, LINE_LIMIT_ISSUE);

/** The largest unit price or cost that keeps a line of this quantity within the limits. */
export function maxUnitAmount(quantityMilli: number): number {
  if (quantityMilli === 0) return LIMITS.unitAmount;
  return Math.min(
    LIMITS.unitAmount,
    Math.floor((MAX_LINE_AMOUNT * QUANTITY_SCALE) / quantityMilli),
  );
}

/** The largest quantity that keeps a line with these unit amounts within the limits. */
export function maxQuantityMilli(...unitAmounts: number[]): number {
  const largest = Math.max(1, ...unitAmounts);
  return Math.min(LIMITS.quantityMilli, Math.floor((MAX_LINE_AMOUNT * QUANTITY_SCALE) / largest));
}

export const sectionSchema = z.object({
  id,
  title: shortText,
  items: z.array(lineItemSchema).max(LIMITS.itemsPerSection),
});

export const packagesSchema = z.object({
  tiers: z
    .array(z.object({ id, name: shortText, description: longTextSchema }))
    .min(2)
    .max(LIMITS.packages),
  /** Marked as such for the client. */
  recommendedId: id.nullable(),
  /** The one whose totals count until the client has decided. */
  defaultId: id,
});

export const milestoneSchema = z.object({
  id,
  title: shortText,
  description: longTextSchema,
  /** Days between the project start and the start of this milestone. */
  startOffsetDays: z.int().min(0).max(LIMITS.scheduleDays),
  durationDays: z.int().min(1).max(LIMITS.scheduleDays),
  deliverables: z.array(shortText).max(LIMITS.deliverables),
});

export const scheduleSchema = z.object({
  /** `null` while the start date is unknown: the timeline is then relative ("day 1-10"). */
  startDate: isoDateSchema.nullable(),
  /** Count only Monday-Friday. Public holidays are not taken into account. */
  skipWeekends: z.boolean(),
  milestones: z.array(milestoneSchema).max(LIMITS.milestones),
});

export const paymentStageSchema = z.object({
  id,
  label: shortText,
  /** 0 only while the author is still filling in the plan; such a quote cannot be sent. */
  shareBps: rateBpsSchema,
  due: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('acceptance') }),
    z.object({ kind: z.literal('milestone'), milestoneId: id }),
    z.object({ kind: z.literal('date'), date: isoDateSchema }),
  ]),
});

interface Referencing {
  sections: { id: string; items: { id: string; packageIds: string[] | null }[] }[];
  packages: { tiers: { id: string }[]; recommendedId: string | null; defaultId: string } | null;
  schedule: { milestones: { id: string }[] };
  paymentStages: { id: string; due: { kind: string; milestoneId?: string } }[];
}

/** Ids are unique within their kind, and refer only to milestones and packages that exist. */
export function checkReferences(content: Referencing, ctx: z.RefinementCtx) {
  const reportDuplicates = (ids: string[], path: string[]) => {
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: 'custom', message: 'Duplicate id', path });
    }
  };
  const milestoneIds = content.schedule.milestones.map((milestone) => milestone.id);
  reportDuplicates(
    content.sections.map((section) => section.id),
    ['sections'],
  );
  reportDuplicates(
    content.sections.flatMap((section) => section.items.map((item) => item.id)),
    ['sections'],
  );
  reportDuplicates(
    content.paymentStages.map((stage) => stage.id),
    ['paymentStages'],
  );
  reportDuplicates(milestoneIds, ['schedule', 'milestones']);

  content.paymentStages.forEach(({ due }, index) => {
    if (due.milestoneId !== undefined && !milestoneIds.includes(due.milestoneId)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Unknown milestone',
        path: ['paymentStages', index, 'due', 'milestoneId'],
      });
    }
  });

  const { packages } = content;
  const packageIds = packages?.tiers.map((tier) => tier.id) ?? [];
  reportDuplicates(packageIds, ['packages', 'tiers']);
  const requirePackage = (packageId: string | null, path: (string | number)[]) => {
    if (packageId !== null && !packageIds.includes(packageId)) {
      ctx.addIssue({ code: 'custom', message: 'Unknown package', path });
    }
  };
  if (packages) {
    requirePackage(packages.defaultId, ['packages', 'defaultId']);
    requirePackage(packages.recommendedId, ['packages', 'recommendedId']);
  }
  content.sections.forEach((section, sectionIndex) => {
    section.items.forEach((item, itemIndex) => {
      if (item.packageIds === null) return;
      const path = ['sections', sectionIndex, 'items', itemIndex, 'packageIds'];
      if (!packages || new Set(item.packageIds).size !== item.packageIds.length) {
        ctx.addIssue({ code: 'custom', message: 'Unexpected packages', path });
      }
      for (const packageId of item.packageIds) requirePackage(packageId, path);
    });
  });
}

export const quoteSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id,
    /** Shared by all revisions, e.g. `TKL-2026-001`. */
    number: quoteNumberSchema,
    revision: z.int().min(1).max(999),
    status: statusSchema,
    title: shortText,
    language: languageSchema,
    currency: currencySchema,
    issueDate: isoDateSchema,
    validUntil: isoDateSchema,
    sender: partySchema,
    client: partySchema,
    brand: brandSchema,
    sections: z.array(sectionSchema).max(LIMITS.sections),
    /** `null` for an ordinary quote with a single scope. */
    packages: packagesSchema.nullable(),
    /** Applied to the subtotal, after line discounts. */
    discount: discountSchema.nullable(),
    /** The rate is kept while disabled so that toggling does not lose it. */
    withholding: z.object({ enabled: z.boolean(), rateBps: rateBpsSchema }),
    paymentStages: z.array(paymentStageSchema).max(LIMITS.paymentStages),
    schedule: scheduleSchema,
    notes: longTextSchema,
    terms: longTextSchema,
    showSignatureBlock: z.boolean(),
    /** Shown to the client. `null` unless the author wants the account in the quote itself. */
    bank: bankAccountSchema.nullable(),
    /** Signature or stamp of the sender. `null` unless the author added it to this quote. */
    signatureDataUrl: signatureDataUrlSchema,
    /** When the quote left the draft state. `null` for drafts and where v1 did not record it. */
    sentAt: z.iso.datetime().nullable(),
    /** When it was approved or rejected. `null` while open, and where v1 did not record it. */
    decidedAt: z.iso.datetime().nullable(),
    /** The package the client took. Set exactly while a quote with packages is approved. */
    acceptedPackageId: id.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .superRefine((quote, ctx) => {
    checkReferences(quote, ctx);
    const { packages, acceptedPackageId } = quote;
    const isValid =
      packages && quote.status === 'approved'
        ? packages.tiers.some((tier) => tier.id === acceptedPackageId)
        : acceptedPackageId === null;
    if (!isValid) {
      ctx.addIssue({ code: 'custom', message: 'Wrong package', path: ['acceptedPackageId'] });
    }
  });

export type Currency = z.infer<typeof currencySchema>;
export type Language = z.infer<typeof languageSchema>;
export type QuoteStatus = z.infer<typeof statusSchema>;
export type Party = z.infer<typeof partySchema>;
export type Design = z.infer<typeof designSchema>;
export type BankAccount = z.infer<typeof bankAccountSchema>;
export type Packages = z.infer<typeof packagesSchema>;
export type Brand = z.infer<typeof brandSchema>;
export type Discount = z.infer<typeof discountSchema>;
export type LineItem = z.infer<typeof lineItemSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Milestone = z.infer<typeof milestoneSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type PaymentStage = z.infer<typeof paymentStageSchema>;
export type Quote = z.infer<typeof quoteSchema>;
