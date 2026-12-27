/** What to do with the message a client sent back. Everything in it is untrusted. */
import { z } from 'zod';
import { toClientQuote } from './client-quote';
import { applyChoice, type ClientChoice } from './editing';
import {
  changeStatus,
  createRevision,
  groupFamilies,
  type QuoteFamily,
  type Stamp,
} from './lifecycle';
import { isInPackage } from './packages';
import type { Quote } from './quote';
import {
  decodeReply,
  fingerprintOf,
  normalizeSymbols,
  REPLY_PREFIX,
  type Decision,
  type Reply,
} from './reply-code';

/** A whole mail thread fits; anything longer was pasted by mistake. */
export const MAX_MESSAGE_LENGTH = 200_000;
const messageSchema = z.string().max(MAX_MESSAGE_LENGTH);

/** Some programs turn the hyphens into other dashes. */
const DASH = '[-\\u2010-\\u2015\\u2212]';
const CODE = new RegExp(`(?<![0-9A-Z])${REPLY_PREFIX}((?:${DASH}[0-9A-Z]{1,4}){1,300})`, 'gi');

export type ReadProblem = 'none' | 'damaged' | 'unsupported' | 'several' | 'too-long';

/** Finds the code anywhere in a message. A thread may well repeat the same one. */
export function readReply(message: string): Reply | ReadProblem {
  if (!messageSchema.safeParse(message).success) return 'too-long';
  const codes = new Set(
    [...message.matchAll(CODE)].map(([, symbols = '']) => normalizeSymbols(symbols)),
  );
  const [first] = codes;
  if (first === undefined) return 'none';
  return codes.size > 1 ? 'several' : decodeReply(first);
}

/** What the client chose, applied to one revision that is stored here. */
export interface MatchedReply extends ClientChoice {
  quoteId: string;
  decision: Decision;
  /** Whether these are the options that the quote already has selected in this package. */
  isSameChoice: boolean;
}

/** In the order of the file. A line that is in no package is not offered. */
const optionsOf = (quote: Quote) =>
  quote.sections
    .flatMap((section) => section.items)
    .filter((item) => item.inclusion !== 'included' && item.packageIds?.length !== 0);

/**
 * Finds the revision a reply belongs to, or `null` if there is none. The fingerprint covers the
 * content, so a quote that merely has the same number does not match. Drafts never do: their files
 * carry no code, and their content may still change.
 */
export async function matchReply(
  reply: Reply,
  quotes: readonly Quote[],
): Promise<MatchedReply | null> {
  const candidates = await Promise.all(
    quotes
      .filter((quote) => quote.status !== 'draft')
      .map(async (quote) => ({ quote, fingerprint: await fingerprintOf(toClientQuote(quote)) })),
  );
  const quote = candidates.find(({ fingerprint }) => fingerprint === reply.fingerprint)?.quote;
  if (!quote) return null;
  const options = optionsOf(quote);
  const isComplete =
    reply.chosen.length === Math.ceil(options.length / 8) * 8 &&
    !reply.chosen.slice(options.length).includes(true);
  if (!isComplete) return null;
  const hasPackages = quote.packages !== null;
  if (hasPackages !== (reply.packageIndex !== null)) return null;
  const packageId = quote.packages?.tiers[reply.packageIndex ?? 0]?.id ?? null;
  if (hasPackages && packageId === null) return null;
  const chosen = options.filter((_, index) => reply.chosen[index]);
  // The file never writes this, so somebody or something else did.
  if (!chosen.every((item) => isInPackage(item, packageId))) return null;
  return {
    quoteId: quote.id,
    decision: reply.decision,
    packageId,
    optionIds: chosen.map(({ id }) => id),
    isSameChoice: options.every(
      (item, index) =>
        !isInPackage(item, packageId) ||
        (item.inclusion === 'optional-selected') === reply.chosen[index],
    ),
  };
}

/**
 * - `approve`: accepted exactly as sent, in one of the packages if there are any.
 * - `revise`: other lines were chosen, or a change is wanted. The author has to look at it and send
 *   it, because the client has not seen that document yet. Also for another package than the one
 *   that is approved already: payments may depend on it.
 * - `done`: accepted as sent, and already marked as approved.
 * - `superseded`: there is a newer revision, which this reply says nothing about.
 */
export type ReplyStep = 'approve' | 'revise' | 'done' | 'superseded';

export function nextStep(reply: MatchedReply, { current }: QuoteFamily): ReplyStep {
  if (current.id !== reply.quoteId) return 'superseded';
  if (reply.decision === 'change' || !reply.isSameChoice) return 'revise';
  if (current.status !== 'approved') return 'approve';
  return current.acceptedPackageId === reply.packageId ? 'done' : 'revise';
}

export const familyOf = (quotes: readonly Quote[], quoteId: string): QuoteFamily | undefined =>
  groupFamilies(quotes).find(({ current, previous }) =>
    [current, ...previous].some(({ id }) => id === quoteId),
  );

/** The quote as it has to be stored: approved, or a new draft with the lines the client chose. */
export function applyReply(reply: MatchedReply, family: QuoteFamily, stamp: Stamp): Quote {
  const step = nextStep(reply, family);
  if (step === 'approve') return changeStatus(family, 'approved', stamp, reply.packageId);
  if (step !== 'revise') throw new Error('This reply can no longer be applied');
  return applyChoice(createRevision(family, stamp), reply);
}
