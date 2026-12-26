/** When it is time to ask a client about a quote. Derived from its dates, so nothing is stored. */
import { addCalendarDays, daysBetween, toLocalIsoDate } from './dates';
import { groupFamilies, isExpired } from './lifecycle';
import type { Quote } from './quote';

export const FOLLOW_UP_AFTER_DAYS = 3;
const LAST_DAYS = 3;

export interface FollowUp {
  /** Days since it was sent; `null` where that was not recorded or was only just. */
  waitingDays: number | null;
  /** Days until it expires; `null` if that is still further away. */
  daysLeft: number | null;
}

/**
 * `null` as long as there is no reason to ask. Expired quotes have a status of their own, and the
 * client can no longer accept them as they are.
 */
export function followUpOf(quote: Quote, today: string): FollowUp | null {
  if (quote.status !== 'sent' || isExpired(quote, today)) return null;
  const waiting =
    quote.sentAt === null ? 0 : daysBetween(toLocalIsoDate(new Date(quote.sentAt)), today);
  const left = daysBetween(today, quote.validUntil);
  const waitingDays = waiting >= FOLLOW_UP_AFTER_DAYS ? waiting : null;
  const daysLeft = left <= LAST_DAYS ? left : null;
  return waitingDays === null && daysLeft === null ? null : { waitingDays, daysLeft };
}

/**
 * Quotes to ask about, those that expire first at the top. A quote that is being revised is left
 * out: there it is the client who is waiting.
 */
export function dueFollowUps(
  quotes: readonly Quote[],
  today: string,
): { quote: Quote; followUp: FollowUp }[] {
  return groupFamilies(quotes)
    .flatMap(({ current }) => {
      const followUp = followUpOf(current, today);
      return followUp ? [{ quote: current, followUp }] : [];
    })
    .sort(
      ({ quote: a }, { quote: b }) =>
        a.validUntil.localeCompare(b.validUntil) || a.number.localeCompare(b.number),
    );
}

/** The day to be reminded on: three days after sending, or tomorrow if that has passed. */
export function suggestFollowUpDate(quote: Quote, today: string): string {
  const tomorrow = addCalendarDays(today, 1);
  if (quote.sentAt === null) return tomorrow;
  const due = addCalendarDays(toLocalIsoDate(new Date(quote.sentAt)), FOLLOW_UP_AFTER_DAYS);
  return due > tomorrow ? due : tomorrow;
}
