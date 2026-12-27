/**
 * The code with which a client answers from the HTML file, such as `KLM-2C4K-…`.
 *
 * It says which quote it answers, whether it is accepted, and which optional lines were chosen.
 * There is no text and no amount in it: the app looks both up in its own copy of the quote. Anyone
 * who has the file can make such a code, so it proves nothing about who answered.
 *
 * Layout in bytes: version, package and decision (1), fingerprint of the quote (5), one bit per
 * optional line in document order, checksum (3).
 *
 * Version 2 names the package that the client chose. A quote without packages keeps using version 1,
 * where the bits for it are zero.
 *
 * Runs in the app and inside the file. Keep it free of heavy imports.
 */
import type { ClientQuote } from './client-quote';

export const REPLY_PREFIX = 'KLM';
const VERSION = 1;
const PACKAGES_VERSION = 2;
/** Three bits. */
const MAX_PACKAGE_INDEX = 7;
const FINGERPRINT_BYTES = 5;
const CHECKSUM_BYTES = 3;

/** Without I, L, O and U, which are easy to misread. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export type Decision = 'accept' | 'change';

export interface Reply {
  decision: Decision;
  /** Which of the packages it is about. `null` in a quote without packages. */
  packageIndex: number | null;
  /** Hexadecimal. */
  fingerprint: string;
  /** The optional lines in document order. May be followed by up to seven that do not exist. */
  chosen: boolean[];
}

/** Finds typing errors and lost characters (FNV-1a). Not a protection against forgery. */
function checksum(bytes: readonly number[]): number[] {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  const folded = (hash >>> 24) ^ (hash & 0xffffff);
  return [folded >>> 16, (folded >>> 8) & 255, folded & 255];
}

/** Regroups bits, most significant first; what is missing at the end counts as zero. */
function regroup(values: readonly number[], from: number, to: number): number[] {
  const bits = values.flatMap((value) =>
    Array.from({ length: from }, (_, index) => (value >> (from - 1 - index)) & 1),
  );
  const groups: number[] = [];
  for (let start = 0; start < bits.length; start += to) {
    let group = 0;
    for (let index = start; index < start + to; index++) group = group * 2 + (bits[index] ?? 0);
    groups.push(group);
  }
  return groups;
}

export function encodeReply({ decision, packageIndex, fingerprint, chosen }: Reply): string {
  if (packageIndex !== null && packageIndex > MAX_PACKAGE_INDEX)
    throw new Error('Too many packages');
  const version = packageIndex === null ? VERSION : PACKAGES_VERSION;
  const body = [
    version * 16 + (packageIndex ?? 0) * 2 + (decision === 'accept' ? 1 : 0),
    ...(fingerprint.match(/../g) ?? []).map((pair) => parseInt(pair, 16)),
    ...regroup(chosen.map(Number), 1, 8),
  ];
  const symbols = regroup([...body, ...checksum(body)], 8, 5).map((value) => ALPHABET[value]);
  return [REPLY_PREFIX, ...(symbols.join('').match(/.{1,4}/g) ?? [])].join('-');
}

/** Case, separators and letters that look like digits do not matter. */
export const normalizeSymbols = (symbols: string) =>
  symbols
    .replace(/[^0-9a-z]/gi, '')
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');

export type DecodedReply = Reply | 'damaged' | 'unsupported';

/** `symbols` is the code without its prefix. */
export function decodeReply(symbols: string): DecodedReply {
  const values = Array.from(normalizeSymbols(symbols), (symbol) => ALPHABET.indexOf(symbol));
  if (values.includes(-1)) return 'damaged';

  const byteCount = Math.floor((values.length * 5) / 8);
  const all = regroup(values, 5, 8);
  const body = all.slice(0, byteCount - CHECKSUM_BYTES);
  const [head = 0, ...rest] = body;
  if (rest.length < FINGERPRINT_BYTES) return 'damaged';
  // One spelling per reply: written again, it has to give the same symbols.
  const expected = regroup([...body, ...checksum(body)], 8, 5);
  if (expected.length !== values.length || expected.some((value, index) => value !== values[index]))
    return 'damaged';
  const version = head >> 4;
  if (version > PACKAGES_VERSION) return 'unsupported';
  const packageIndex = (head >> 1) & MAX_PACKAGE_INDEX;
  // There never was a version 0, and version 1 does not use the bits of the package.
  if (version === 0 || (version === VERSION && packageIndex !== 0)) return 'damaged';

  return {
    decision: head & 1 ? 'accept' : 'change',
    packageIndex: version === VERSION ? null : packageIndex,
    fingerprint: rest
      .slice(0, FINGERPRINT_BYTES)
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join(''),
    chosen: regroup(rest.slice(FINGERPRINT_BYTES), 8, 1).map((bit) => bit === 1),
  };
}

/**
 * Stands for everything the client agrees to in this revision. Fields are listed by hand, in an
 * order that must never change: clients answer files that were made by earlier versions of the app.
 */
export async function fingerprintOf(quote: ClientQuote): Promise<string> {
  const lines = new Map(
    [...quote.sections.flatMap((section) => section.lines), ...quote.optionalLines].map(
      (line) => [line.id, line] as const,
    ),
  );
  const { discount } = quote.basis;
  const { packages } = quote;
  const content = JSON.stringify([
    [quote.number, quote.revision, quote.title, quote.language, quote.currency],
    [quote.issueDate, quote.validUntil],
    packages
      ? packages.lines.map((line) => [
          [line.title, line.description, line.unit, line.quantityMilli, line.unitPrice],
          [line.net, line.taxRateBps, line.inclusion],
          packages.tiers.map(({ id }) => line.packageIds.includes(id)),
        ])
      : quote.basis.lines.map((basis) => {
          const line = lines.get(basis.id);
          return [
            [line?.title, line?.description, line?.unit, line?.quantityMilli, line?.unitPrice],
            [basis.net, basis.taxRateBps, basis.isOptional, basis.isSelected],
          ];
        }),
    discount && [discount.kind, discount.kind === 'percent' ? discount.rateBps : discount.amount],
    quote.totals.withholding?.rateBps,
    quote.paymentStages.map(({ label, shareBps, due }) => [
      label,
      shareBps,
      due.kind,
      due.kind === 'milestone' ? due.milestoneTitle : due.kind === 'date' ? due.date : null,
    ]),
    quote.timeline.milestones.map((milestone) => [
      [milestone.title, milestone.description, milestone.deliverables],
      [milestone.startDay, milestone.endDay, milestone.startDate, milestone.endDate],
    ]),
    [quote.notes, quote.terms],
    // Not which of them counts for now: that changes with the approval, the offer does not.
    ...(packages
      ? [packages.tiers.map((tier) => [tier.name, tier.description, tier.isRecommended])]
      : []),
  ]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
  return Array.from(new Uint8Array(digest).slice(0, FINGERPRINT_BYTES), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
