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

/** v3 (app version 4) added packages and the bank account. */
function fromV2(quote: Record<string, unknown>): Record<string, unknown> {
  return { ...quote, schemaVersion: 3, packages: null, bank: null, acceptedPackageId: null };
}

/** v4 (app version 5) added the signature. */
function fromV3(quote: Record<string, unknown>): Record<string, unknown> {
  return { ...quote, schemaVersion: 4, signatureDataUrl: null };
}

export function migrateQuote(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  let quote = raw;
  if (quote.schemaVersion === 1) quote = fromV1(quote);
  if (quote.schemaVersion === 2) quote = fromV2(quote);
  if (quote.schemaVersion === 3) quote = fromV3(quote);
  return quote;
}

/** Reads a quote of any known version. New and edited quotes go through `quoteSchema` instead. */
export const storedQuoteSchema = z.preprocess(migrateQuote, quoteSchema);

/**
 * v2 added the library, v3 the jobs, v4 only fields. Quotes are upgraded one by one, by
 * `storedQuoteSchema`, and what was added to settings and the library has a default there.
 */
export function migrateBackup(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const library = raw.kind === 'workspace' ? { clients: [], catalog: [], templates: [] } : {};
  let backup = raw;
  if (backup.version === 1) backup = { ...backup, version: 2, ...library };
  if (backup.version === 2) backup = { ...backup, version: 3, jobs: [] };
  if (backup.version === 3) backup = { ...backup, version: 4 };
  return backup;
}
