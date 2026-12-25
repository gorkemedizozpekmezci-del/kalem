import { z } from 'zod';
import type { Quote } from './quote';

export const DEFAULT_NUMBER_PREFIX = 'TKL';

export const numberPrefixSchema = z.string().regex(/^[\p{L}\p{N}]{1,10}$/u);

/** Last sequence handed out per `PREFIX-YEAR`, so that deleting a quote never frees its number. */
export const countersSchema = z.record(z.string(), z.int().min(0));
export type Counters = z.infer<typeof countersSchema>;

/** `TKL-2026-001`, and `TKL-2026-001-R2` from the second revision on. */
export function formatQuoteNumber(quote: Pick<Quote, 'number' | 'revision'>): string {
  return quote.revision === 1 ? quote.number : `${quote.number}-R${quote.revision}`;
}

/**
 * The next free number for a prefix and year. Looks at both the counter and the numbers in use,
 * because imported quotes may be ahead of the counter.
 */
export function nextQuoteNumber(input: {
  prefix: string;
  year: number;
  counters: Counters;
  numbersInUse: Iterable<string>;
}): { number: string; counters: Counters } {
  const series = `${input.prefix}-${input.year}`;
  let highest = input.counters[series] ?? 0;
  for (const number of input.numbersInUse) {
    if (!number.startsWith(`${series}-`)) continue;
    const sequence = number.slice(series.length + 1);
    if (/^\d{1,9}$/.test(sequence)) highest = Math.max(highest, Number(sequence));
  }
  const next = highest + 1;
  return {
    number: `${series}-${String(next).padStart(3, '0')}`,
    counters: { ...input.counters, [series]: next },
  };
}

export function mergeCounters(a: Counters, b: Counters): Counters {
  const merged = { ...a };
  for (const [series, value] of Object.entries(b)) {
    merged[series] = Math.max(merged[series] ?? 0, value);
  }
  return merged;
}
