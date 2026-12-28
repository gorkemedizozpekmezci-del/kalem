/**
 * Status and revision rules:
 *
 * - Only drafts are editable. Leaving `draft` is final; changes need a new revision.
 * - `sent`, `approved` and `rejected` can be switched freely to correct a misclick.
 * - Only the latest revision of a quote is live. Earlier ones are read-only history, which is why
 *   every operation here takes the whole family and works on its current revision.
 */
import { addCalendarDays, daysBetween } from './dates';
import { EMPTY_PARTY, type SenderProfile } from './profile';
import { quoteSchema, SCHEMA_VERSION, type Language, type Quote, type QuoteStatus } from './quote';
import { checkBeforeSending } from './send-check';

/** All revisions that share a quote number. */
export interface QuoteFamily {
  number: string;
  current: Quote;
  /** Read-only history, newest first. */
  previous: Quote[];
}

/** Supplied by the caller to keep the domain free of clocks and randomness. */
export interface Stamp {
  id: string;
  /** ISO timestamp. */
  now: string;
  /** ISO date on the user's clock. */
  today: string;
}

const DEFAULT_VALIDITY_DAYS = 30;
const LOCKED_STATUSES: readonly QuoteStatus[] = ['sent', 'approved', 'rejected'];

/** Groups quotes into families, most recently changed first. */
export function groupFamilies(quotes: readonly Quote[]): QuoteFamily[] {
  return [...Map.groupBy(quotes, (quote) => quote.number)]
    .flatMap(([number, revisions]) => {
      const [current, ...previous] = revisions.toSorted((a, b) => b.revision - a.revision);
      return current ? [{ number, current, previous }] : [];
    })
    .toSorted(
      (a, b) =>
        b.current.updatedAt.localeCompare(a.current.updatedAt) || b.number.localeCompare(a.number),
    );
}

export function allowedStatuses(status: QuoteStatus): QuoteStatus[] {
  return status === 'draft' ? ['sent'] : LOCKED_STATUSES.filter((other) => other !== status);
}

/** The revision that was agreed on last. Newer ones that are not approved change nothing yet. */
export const agreedRevision = ({ current, previous }: QuoteFamily): Quote | null =>
  [current, ...previous].find(({ status }) => status === 'approved') ?? null;

/** `acceptedPackageId` says which package was approved. A quote with packages cannot do without. */
export function changeStatus(
  { current }: QuoteFamily,
  status: QuoteStatus,
  { now, today }: Pick<Stamp, 'now' | 'today'>,
  acceptedPackageId: string | null = null,
): Quote {
  if (!allowedStatuses(current.status).includes(status)) {
    throw new Error(`Cannot change status from ${current.status} to ${status}`);
  }
  const tierIds: (string | null)[] = current.packages?.tiers.map(({ id }) => id) ?? [null];
  if (status === 'approved' && !tierIds.includes(acceptedPackageId)) {
    throw new Error('This package does not exist');
  }
  if (current.status === 'draft') {
    const { blockers } = checkBeforeSending(current, today);
    if (blockers.length > 0) throw new Error(`Cannot be sent yet: ${blockers.join(', ')}`);
  }
  return {
    ...current,
    status,
    sentAt: current.status === 'draft' ? now : current.sentAt,
    // Going back to "sent" corrects a misclick, so there was no decision after all.
    decidedAt: status === 'sent' ? null : now,
    acceptedPackageId: status === 'approved' ? acceptedPackageId : null,
    updatedAt: now,
  };
}

/**
 * Accepts edited content for a draft. Identity and status always come from the stored quote, and
 * the result has to pass the schema: an invalid record would be unreadable after a reload.
 */
export function updateDraft({ current }: QuoteFamily, edited: Quote, now: string): Quote {
  if (current.id !== edited.id || current.status !== 'draft') {
    throw new Error('This quote is no longer an editable draft');
  }
  const { id, number, revision, status, sentAt, decidedAt, acceptedPackageId, createdAt } = current;
  const result = quoteSchema.safeParse({
    ...edited,
    ...{ id, number, revision, status, sentAt, decidedAt, acceptedPackageId, createdAt },
    updatedAt: now,
  });
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => issue.path.map(String).join('.'));
  throw new Error(`Invalid value in ${fields.join(', ')}`);
}

/** Derived, not stored: a sent quote whose last valid day has passed. */
export function isExpired(quote: Pick<Quote, 'status' | 'validUntil'>, today: string): boolean {
  return quote.status === 'sent' && quote.validUntil < today;
}

export function canRevise(family: QuoteFamily): boolean {
  return family.current.status !== 'draft';
}

/** A fresh draft of the same content, valid for as long as the original was. */
function redraft(source: Quote, stamp: Stamp): Quote {
  const validityDays = Math.max(0, daysBetween(source.issueDate, source.validUntil));
  return {
    ...source,
    id: stamp.id,
    status: 'draft',
    issueDate: stamp.today,
    validUntil: addCalendarDays(stamp.today, validityDays),
    // It was given for the other document.
    signatureDataUrl: null,
    sentAt: null,
    decidedAt: null,
    acceptedPackageId: null,
    createdAt: stamp.now,
    updatedAt: stamp.now,
  };
}

export function createRevision(family: QuoteFamily, stamp: Stamp): Quote {
  if (!canRevise(family)) throw new Error('A draft is edited directly instead of being revised');
  const { current } = family;
  const draft = { ...redraft(current, stamp), revision: current.revision + 1 };
  const { packages, acceptedPackageId } = current;
  // What was agreed is where the next revision starts from.
  return packages && acceptedPackageId !== null
    ? { ...draft, packages: { ...packages, defaultId: acceptedPackageId } }
    : draft;
}

export function duplicateQuote(source: Quote, number: string, stamp: Stamp): Quote {
  return { ...redraft(source, stamp), number, revision: 1 };
}

export function createQuote(
  number: string,
  language: Language,
  profile: SenderProfile,
  stamp: Stamp,
): Quote {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: stamp.id,
    number,
    revision: 1,
    status: 'draft',
    title: '',
    language,
    currency: profile.currency,
    issueDate: stamp.today,
    validUntil: addCalendarDays(stamp.today, DEFAULT_VALIDITY_DAYS),
    sender: profile.sender,
    client: EMPTY_PARTY,
    brand: profile.brand,
    sections: [],
    packages: null,
    discount: null,
    withholding: { enabled: false, rateBps: 2_000 },
    paymentStages: [],
    schedule: { startDate: null, skipWeekends: true, milestones: [] },
    notes: '',
    terms: profile.terms,
    showSignatureBlock: true,
    bank: null,
    signatureDataUrl: null,
    sentAt: null,
    decidedAt: null,
    acceptedPackageId: null,
    createdAt: stamp.now,
    updatedAt: stamp.now,
  };
}
