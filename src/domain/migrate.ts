/**
 * Upgrades quotes written by older versions of the app, one schema version at a time. Works on raw
 * data and invents nothing: whatever does not look like an old quote is passed on unchanged, for
 * `quoteSchema` to judge.
 */
import { z } from 'zod';
import { quoteSchema } from './quote';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** v2 added the document design and the times of sending and deciding, which v1 did not record. */
function fromV1(quote: Record<string, unknown>): Record<string, unknown> {
  return {
    ...quote,
    schemaVersion: 2,
    brand: isRecord(quote.brand) ? { ...quote.brand, design: 'classic' } : quote.brand,
    sentAt: null,
    decidedAt: null,
  };
}

export function migrateQuote(raw: unknown): unknown {
  return isRecord(raw) && raw.schemaVersion === 1 ? fromV1(raw) : raw;
}

/** Reads a quote of any known version. New and edited quotes go through `quoteSchema` instead. */
export const storedQuoteSchema = z.preprocess(migrateQuote, quoteSchema);

/** v2 added the library. Quotes are upgraded one by one, by `storedQuoteSchema`. */
export function migrateBackup(raw: unknown): unknown {
  if (!isRecord(raw) || raw.version !== 1) return raw;
  const library = raw.kind === 'workspace' ? { clients: [], catalog: [], templates: [] } : {};
  return { ...raw, version: 2, ...library };
}
