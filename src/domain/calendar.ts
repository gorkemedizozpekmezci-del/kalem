/** The dates of a quote, and the calendar file (iCalendar, RFC 5545) to take them along in. */
import { addCalendarDays, toLocalIsoDate } from './dates';
import { computePaymentPlan } from './payment-plan';
import { computePricing } from './pricing';
import type { PaymentStage, Quote } from './quote';
import { computeTimeline } from './schedule';

export interface PaymentDate {
  stageId: string;
  /** 1-based, to name a stage without a label. */
  position: number;
  label: string;
  amount: number;
  date: string;
}

/** `acceptance`: not approved yet. `start`: the project has no start date. */
export type UndatedPayment = Omit<PaymentDate, 'date' | 'amount'> & {
  reason: 'acceptance' | 'start';
};

/** When each payment is due, and which ones cannot have a date yet. */
export function paymentDates(quote: Quote): { dated: PaymentDate[]; undated: UndatedPayment[] } {
  const plan = computePaymentPlan(quote.paymentStages, computePricing(quote).payable);
  const timeline = computeTimeline(quote.schedule);
  /** `null` as long as it is unknown. */
  const dateOf = (due: PaymentStage['due']): string | null => {
    switch (due.kind) {
      case 'date':
        return due.date;
      case 'milestone':
        return (
          timeline.milestones.find(({ milestoneId }) => milestoneId === due.milestoneId)?.endDate ??
          null
        );
      case 'acceptance':
        return quote.status === 'approved' && quote.decidedAt !== null
          ? toLocalIsoDate(new Date(quote.decidedAt))
          : null;
    }
  };
  const dated: PaymentDate[] = [];
  const undated: UndatedPayment[] = [];
  quote.paymentStages.forEach(({ id, label, due }, index) => {
    const stage = { stageId: id, position: index + 1, label };
    const date = dateOf(due);
    if (date === null) {
      undated.push({ ...stage, reason: due.kind === 'acceptance' ? 'acceptance' : 'start' });
    } else {
      dated.push({ ...stage, amount: plan.stages[index]?.amount ?? 0, date });
    }
  });
  return { dated, undated };
}

export interface CalendarEvent {
  /** The same for the same thing each time, so that a second import replaces the first. */
  uid: string;
  /** All day. */
  date: string;
  summary: string;
  description: string;
}

/**
 * Made from the number and not from the id of a quote, which is another one in each revision. Only
 * characters that need no escaping are used.
 */
export const eventUid = (number: string, ...parts: string[]) =>
  [number, ...parts]
    .map((part) => part.replace(/[^0-9A-Za-z-]/g, (unit) => `_${unit.charCodeAt(0).toString(16)}_`))
    .join('.') + '@kalem';

const ALARM_HOUR = 9;
const MAX_LINE_BYTES = 75;

/**
 * Text of a quote must stay text: a line break in it would otherwise start a new property. That
 * includes the characters some programs take for one.
 */
function escapeText(text: string): string {
  return (
    text
      .replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n')
      // eslint-disable-next-line no-control-regex -- They are not allowed in the file.
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .replace(/[\\;,]/g, '\\$&')
      .replace(/\n/g, '\\n')
  );
}

const byteLength = (character: string) => {
  const code = character.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
};

/** Lines are limited in bytes. The space that marks a continuation counts, too. */
function fold(line: string): string {
  let folded = '';
  let used = 0;
  for (const character of line) {
    const bytes = byteLength(character);
    if (used + bytes > MAX_LINE_BYTES) {
      folded += '\r\n ';
      used = 1;
    }
    folded += character;
    used += bytes;
  }
  return folded;
}

const compact = (isoDate: string) => isoDate.replaceAll('-', '');

/** `now` is an ISO timestamp. A later file counts as the newer version of the same events. */
export function createCalendar(events: readonly CalendarEvent[], now: string): string {
  const stamp = `${now.slice(0, 19).replace(/[-:]/g, '')}Z`;
  const sequence = Math.max(0, Math.floor((Date.parse(now) - Date.UTC(2026, 0)) / 1000));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kalem//Kalem 3//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events.flatMap(({ uid, date, summary, description }) => {
      const nextDay = addCalendarDays(date, 1);
      return [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `SEQUENCE:${sequence}`,
        `DTSTART;VALUE=DATE:${compact(date)}`,
        // Exclusive. After the last date there is, the end has to be left out.
        ...(nextDay > date ? [`DTEND;VALUE=DATE:${compact(nextDay)}`] : []),
        `SUMMARY:${escapeText(summary)}`,
        `DESCRIPTION:${escapeText(description)}`,
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(summary)}`,
        `TRIGGER:PT${ALARM_HOUR}H`,
        'END:VALARM',
        'END:VEVENT',
      ];
    }),
    'END:VCALENDAR',
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join('');
}
