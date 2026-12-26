import { describe, expect, it } from 'vitest';
import { dueFollowUps, followUpOf, suggestFollowUpDate } from './follow-up';
import type { Quote } from './quote';
import { buildQuote } from './testing/builders';

const TODAY = '2026-03-10';
/** Noon on the user's clock, so that the day does not depend on where the tests run. */
const noon = (day: string) => new Date(`${day}T12:00:00`).toISOString();
const sent = (overrides: Partial<Quote> = {}) =>
  buildQuote({ status: 'sent', sentAt: noon(TODAY), validUntil: '2026-04-30', ...overrides });

describe('when to follow up', () => {
  it('is after three days, and stays so until there is an answer', () => {
    expect(followUpOf(sent({ sentAt: noon('2026-03-08') }), TODAY)).toBeNull();
    for (const [day, waitingDays] of [
      ['2026-03-07', 3],
      ['2026-03-06', 4],
      ['2026-02-08', 30],
    ] as const) {
      const quote = sent({ sentAt: noon(day) });
      expect(followUpOf(quote, TODAY)).toEqual({ waitingDays, daysLeft: null });
      for (const status of ['draft', 'approved', 'rejected'] as const) {
        expect(followUpOf({ ...quote, status }, TODAY)).toBeNull();
      }
    }
  });

  it('counts days on the clock of the user, not in hours', () => {
    const lateEvening = new Date('2026-03-07T23:59:00').toISOString();
    expect(followUpOf(sent({ sentAt: lateEvening }), TODAY)?.waitingDays).toBe(3);
    const earlyMorning = new Date('2026-03-08T00:01:00').toISOString();
    expect(followUpOf(sent({ sentAt: earlyMorning }), TODAY)).toBeNull();
  });

  it('is in the last three days in any case, but not after the quote has expired', () => {
    const left = (validUntil: string) => followUpOf(sent({ validUntil }), TODAY);
    expect(left('2026-03-14')).toBeNull();
    expect(left('2026-03-13')).toEqual({ waitingDays: null, daysLeft: 3 });
    expect(left(TODAY)).toEqual({ waitingDays: null, daysLeft: 0 });
    expect(followUpOf(sent({ sentAt: noon('2026-02-01'), validUntil: '2026-03-09' }), TODAY)).toBe(
      null,
    );
    // Version 1 did not record when a quote was sent.
    expect(followUpOf(sent({ sentAt: null }), TODAY)).toBeNull();
    expect(followUpOf(sent({ sentAt: null, validUntil: TODAY }), TODAY)?.daysLeft).toBe(0);
  });

  it('lists what expires first at the top, and leaves out what is being revised', () => {
    const old = { sentAt: noon('2026-03-01') };
    const quotes = [
      sent({ ...old, number: 'B', validUntil: '2026-03-20' }),
      sent({ ...old, number: 'A', validUntil: '2026-03-20' }),
      sent({ ...old, number: 'C', validUntil: '2026-03-11' }),
      sent({ number: 'new' }),
      sent({ ...old, number: 'D' }),
      sent({ number: 'D', revision: 2, status: 'draft', sentAt: null }),
    ];
    expect(dueFollowUps(quotes, TODAY).map(({ quote }) => quote.number)).toEqual(['C', 'A', 'B']);
  });

  it('suggests the third day, or tomorrow when that is over', () => {
    expect(suggestFollowUpDate(sent(), TODAY)).toBe('2026-03-13');
    expect(suggestFollowUpDate(sent({ sentAt: noon('2026-03-01') }), TODAY)).toBe('2026-03-11');
    expect(suggestFollowUpDate(sent({ sentAt: null }), TODAY)).toBe('2026-03-11');
  });
});
