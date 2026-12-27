/**
 * INTERNAL. What happened after a quote was approved: payments that came in, and the time and money
 * the work really took.
 *
 * Kept apart from the quote, one record per quote number. An approved quote stays locked, a new
 * revision neither loses nor copies a payment, and nothing in here can get into a `ClientQuote`.
 */
import { z } from 'zod';
import {
  currencySchema,
  idSchema,
  isoDateSchema,
  LIMITS,
  MAX_LINE_AMOUNT,
  quantityMilliSchema,
  quoteNumberSchema,
  shortTextSchema,
} from './quote';

/** With its currency, because a later revision may be in another one. */
export const moneySchema = z.object({ amount: z.int().min(0), currency: currencySchema });
const costSchema = moneySchema.extend({ amount: z.int().min(0).max(MAX_LINE_AMOUNT) });

/** In the unit it was entered in: how long a day is can be changed later. */
export const timeSchema = z.object({
  quantityMilli: quantityMilliSchema,
  unit: z.enum(['hour', 'day']),
});

export const paymentSchema = z.object({
  id: idSchema,
  /** `null` when the quote has no payment plan and is paid in one go. */
  stageId: idSchema.nullable(),
  received: moneySchema,
  paidOn: isoDateSchema,
});

export const jobSchema = z
  .object({
    /** The number of the quote, which all of its revisions share. */
    id: quoteNumberSchema,
    payments: z.array(paymentSchema).max(200),
    /** Per line of the quote. `null` means "not entered". */
    actuals: z
      .array(
        z.object({
          itemId: idSchema,
          time: timeSchema.nullable(),
          extraCost: costSchema.nullable(),
        }),
      )
      .max(LIMITS.sections * LIMITS.itemsPerSection),
    /** Work and expenses that no line of the quote stands for. */
    unplanned: z
      .array(
        z.object({
          id: idSchema,
          label: shortTextSchema,
          time: timeSchema.nullable(),
          cost: costSchema.nullable(),
        }),
      )
      .max(100),
    /** Only finished work says something about how good the estimates are. */
    completedOn: isoDateSchema.nullable(),
    updatedAt: z.iso.datetime(),
  })
  .superRefine((job, ctx) => {
    const lists = {
      payments: job.payments.map(({ id }) => id),
      actuals: job.actuals.map(({ itemId }) => itemId),
      unplanned: job.unplanned.map(({ id }) => id),
    };
    for (const [list, ids] of Object.entries(lists)) {
      if (new Set(ids).size !== ids.length) {
        ctx.addIssue({ code: 'custom', message: 'Duplicate id', path: [list] });
      }
    }
  });

export type Money = z.infer<typeof moneySchema>;
export type WorkTime = z.infer<typeof timeSchema>;
export type Payment = z.infer<typeof paymentSchema>;
export type Job = z.infer<typeof jobSchema>;
export type Actual = Job['actuals'][number];
export type UnplannedWork = Job['unplanned'][number];

export const emptyJob = (number: string, now: string): Job => ({
  id: number,
  payments: [],
  actuals: [],
  unplanned: [],
  completedOn: null,
  updatedAt: now,
});

export const isJobEmpty = ({ payments, actuals, unplanned, completedOn }: Job) =>
  payments.length + actuals.length + unplanned.length === 0 && completedOn === null;
