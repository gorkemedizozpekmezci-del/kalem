/**
 * The persisted quote model. Everything numeric is an integer:
 *
 * - money is in minor units (kuruş, cent, penny): 1050 = 10.50
 * - quantities are in thousandths:                1500 = 1.5 hours
 * - rates are in basis points:                    2000 = 20%
 */
import { z } from 'zod';
import { mulDivRound } from './money';

export const SCHEMA_VERSION = 1;

export const QUANTITY_SCALE = 1_000;
export const FULL_RATE_BPS = 10_000;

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
  shortText: 300,
  addressText: 1_000,
  longText: 10_000,
} as const;

/** Uploaded logos are downscaled before saving; this is the hard limit on the stored result. */
export const MAX_LOGO_DATA_URL_LENGTH = 400_000;

const id = z.string().min(1).max(64);
const shortText = z.string().max(LIMITS.shortText);
export const longTextSchema = z.string().max(LIMITS.longText);
export const isoDateSchema = z.iso.date();
export const rateBpsSchema = z.int().min(0).max(FULL_RATE_BPS);
const unitAmount = z.int().min(0).max(LIMITS.unitAmount);

export const currencySchema = z.enum(['TRY', 'USD', 'EUR', 'GBP']);
export const languageSchema = z.enum(['tr', 'en']);
export const statusSchema = z.enum(['draft', 'sent', 'approved', 'rejected']);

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

export const brandSchema = z.object({
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  logoDataUrl: z
    .string()
    .max(MAX_LOGO_DATA_URL_LENGTH)
    .regex(/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i)
    .nullable(),
});

export const discountSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('percent'), rateBps: rateBpsSchema }),
  z.object({ kind: z.literal('amount'), amount: z.int().min(0) }),
]);

export const lineItemSchema = z
  .object({
    id,
    title: shortText,
    description: longTextSchema,
    /** For `fixed`, quantity is a piece count and the unit price is the price of one piece. */
    unit: z.enum(['hour', 'day', 'fixed']),
    quantityMilli: z.int().min(0).max(LIMITS.quantityMilli),
    unitPrice: unitAmount,
    taxRateBps: rateBpsSchema,
    discount: discountSchema.nullable(),
    /** `optional` lines are offered separately; `optional-selected` ones count towards the total. */
    inclusion: z.enum(['included', 'optional', 'optional-selected']),
    /** INTERNAL. Must never reach client-facing output. `null` means "not entered". */
    unitCost: unitAmount.nullable(),
  })
  .refine(
    (item) =>
      mulDivRound(item.unitPrice, item.quantityMilli, QUANTITY_SCALE) <= MAX_LINE_AMOUNT &&
      mulDivRound(item.unitCost ?? 0, item.quantityMilli, QUANTITY_SCALE) <= MAX_LINE_AMOUNT,
    { error: 'Line amount is too large', path: ['quantityMilli'] },
  );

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

export const quoteSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id,
    /** Shared by all revisions, e.g. `TKL-2026-001`. */
    number: z.string().min(1).max(50),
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
    /** Applied to the subtotal, after line discounts. */
    discount: discountSchema.nullable(),
    /** The rate is kept while disabled so that toggling does not lose it. */
    withholding: z.object({ enabled: z.boolean(), rateBps: rateBpsSchema }),
    paymentStages: z.array(paymentStageSchema).max(LIMITS.paymentStages),
    schedule: scheduleSchema,
    notes: longTextSchema,
    terms: longTextSchema,
    showSignatureBlock: z.boolean(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .superRefine((quote, ctx) => {
    const reportDuplicates = (ids: string[], path: string[]) => {
      if (new Set(ids).size !== ids.length) {
        ctx.addIssue({ code: 'custom', message: 'Duplicate id', path });
      }
    };
    const milestoneIds = quote.schedule.milestones.map((milestone) => milestone.id);
    reportDuplicates(
      quote.sections.map((section) => section.id),
      ['sections'],
    );
    reportDuplicates(
      quote.sections.flatMap((section) => section.items.map((item) => item.id)),
      ['sections'],
    );
    reportDuplicates(
      quote.paymentStages.map((stage) => stage.id),
      ['paymentStages'],
    );
    reportDuplicates(milestoneIds, ['schedule', 'milestones']);

    quote.paymentStages.forEach((stage, index) => {
      if (stage.due.kind === 'milestone' && !milestoneIds.includes(stage.due.milestoneId)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Unknown milestone',
          path: ['paymentStages', index, 'due', 'milestoneId'],
        });
      }
    });
  });

export type Currency = z.infer<typeof currencySchema>;
export type Language = z.infer<typeof languageSchema>;
export type QuoteStatus = z.infer<typeof statusSchema>;
export type Party = z.infer<typeof partySchema>;
export type Brand = z.infer<typeof brandSchema>;
export type Discount = z.infer<typeof discountSchema>;
export type LineItem = z.infer<typeof lineItemSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Milestone = z.infer<typeof milestoneSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export type PaymentStage = z.infer<typeof paymentStageSchema>;
export type Quote = z.infer<typeof quoteSchema>;
