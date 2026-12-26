import * as fc from 'fast-check';
import ICAL from 'ical.js';
import { describe, expect, it } from 'vitest';
import { createCalendar, eventUid, paymentDates, type CalendarEvent } from './calendar';
import { sum } from './money';
import { computePricing } from './pricing';
import type { Quote } from './quote';
import { buildItem, buildMilestone, buildQuote, buildSection } from './testing/builders';

const NOW = '2026-03-10T09:30:15.123Z';
const event: CalendarEvent = {
  uid: eventUid('TKL-2026-001', 'follow-up'),
  date: '2026-02-28',
  summary: 'Follow up',
  description: 'Quote',
};

/** Reads a file the way RFC 5545 says, without anything in common with the code that wrote it. */
function parse(file: string): { name: string; value: string }[] {
  expect(file.endsWith('\r\n')).toBe(true);
  const physical = file.slice(0, -2).split('\r\n');
  for (const line of physical) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // eslint-disable-next-line no-control-regex
    expect(line).not.toMatch(/[\u0000-\u0008\u000a-\u001f\u007f\u0085\u2028\u2029]/);
  }
  return physical
    .join('\r\n')
    .replaceAll('\r\n ', '')
    .split('\r\n')
    .map((line) => {
      const colon = line.indexOf(':');
      return { name: line.slice(0, colon), value: line.slice(colon + 1) };
    });
}
const unescape = (value: string) =>
  value.replace(/\\(.)/g, (_, character: string) => (character === 'n' ? '\n' : character));
const valuesOf = (file: string, name: string) =>
  parse(file)
    .filter((line) => line.name === name)
    .map(({ value }) => value);

const EVENT_LINES = [
  ...['BEGIN', 'UID', 'DTSTAMP', 'SEQUENCE', 'DTSTART;VALUE=DATE', 'DTEND;VALUE=DATE'],
  ...['SUMMARY', 'DESCRIPTION', 'TRANSP'],
  ...['BEGIN', 'ACTION', 'DESCRIPTION', 'TRIGGER', 'END', 'END'],
];
const HEAD = ['BEGIN', 'VERSION', 'PRODID', 'CALSCALE', 'METHOD'];

describe('the calendar file', () => {
  it('has one all-day event per date, with an exclusive end', () => {
    const file = createCalendar([event, { ...event, date: '2026-12-31' }], NOW);
    expect(parse(file).map(({ name }) => name)).toEqual([
      ...HEAD,
      ...EVENT_LINES,
      ...EVENT_LINES,
      'END',
    ]);
    expect(valuesOf(file, 'DTSTART;VALUE=DATE')).toEqual(['20260228', '20261231']);
    expect(valuesOf(file, 'DTEND;VALUE=DATE')).toEqual(['20260301', '20270101']);
    expect(valuesOf(file, 'DTSTAMP')[0]).toBe('20260310T093015Z');
    expect(valuesOf(file, 'TRIGGER')[0]).toBe('PT9H');
  });

  it('leaves out the end after the last date there is', () => {
    const file = createCalendar([{ ...event, date: '9999-12-31' }], NOW);
    expect(file).toContain('DTSTART;VALUE=DATE:99991231\r\n');
    expect(file).not.toContain('DTEND');
  });

  it('keeps the same events under the same name, as a newer version', () => {
    const [first, second] = [NOW, '2026-03-10T09:30:16.000Z'].map((now) =>
      createCalendar([event], now),
    );
    expect(valuesOf(first ?? '', 'UID')).toEqual(valuesOf(second ?? '', 'UID'));
    expect(Number(valuesOf(second ?? '', 'SEQUENCE')[0])).toBe(
      Number(valuesOf(first ?? '', 'SEQUENCE')[0]) + 1,
    );
    // A computer with a wrong clock still gets a valid number.
    expect(valuesOf(createCalendar([event], '2001-01-01T00:00:00.000Z'), 'SEQUENCE')).toEqual([
      '0',
    ]);
  });

  it('does not let a title or a name add anything to the calendar', () => {
    const attack =
      'Site\r\nEND:VEVENT\r\nBEGIN:VEVENT\nATTACH:https://evil.example\rURL:x\u2028ORGANIZER:y\u0085Z:1\u0000;,\\n\\';
    const file = createCalendar([{ ...event, summary: attack, description: attack }], NOW);
    expect(parse(file).map(({ name }) => name)).toEqual([...HEAD, ...EVENT_LINES, 'END']);
    const [summary = ''] = valuesOf(file, 'SUMMARY');
    expect(summary).toBe(
      'Site\\nEND:VEVENT\\nBEGIN:VEVENT\\nATTACH:https://evil.example\\nURL:x\\nORGANIZER:y\\nZ:1\\;\\,\\\\n\\\\',
    );
    // Neither can a number, which people may type themselves.
    expect(eventUid('A;B\r\nURL:x', 'ü,')).toBe('A_3b_B_d__a_URL_3a_x._fc__2c_@kalem');
  });

  it('gives back any text, however long and in any script', () => {
    const text = fc.oneof(
      fc.string({ unit: 'grapheme', maxLength: 400 }),
      fc.string({
        unit: fc.constantFrom('\r', '\n', '\\', ';', ',', ':', ' ', 'ğ', '€', '🙂', 'n'),
      }),
    );
    return fc.assert(
      fc.property(text, text, (summary, description) => {
        const file = createCalendar([{ ...event, summary, description }], NOW);
        const expected = (value: string) => value.replace(/\r\n?/g, '\n');
        expect(unescape(valuesOf(file, 'SUMMARY')[0] ?? '')).toBe(expected(summary));
        expect(unescape(valuesOf(file, 'DESCRIPTION')[0] ?? '')).toBe(expected(description));
        expect(parse(file)).toHaveLength(HEAD.length + EVENT_LINES.length + 1);
      }),
    );
  });

  it('names different things differently', () => {
    const uids = [
      eventUid('A-1', 'payment', 'x'),
      eventUid('A-1', 'payment', 'y'),
      eventUid('A-1', 'follow-up'),
      eventUid('A.1', 'follow-up'),
      eventUid('A_1', 'follow-up'),
      eventUid('A', '1', 'follow-up'),
    ];
    expect(new Set(uids).size).toBe(uids.length);
  });
});

/** The parser of Mozilla Thunderbird, which has its own idea of what the standard says. */
describe('the calendar file, read by ical.js', () => {
  const read = (file: string) => {
    const calendar = new ICAL.Component(ICAL.parse(file) as unknown[]);
    return {
      calendar,
      events: calendar.getAllSubcomponents('vevent').map((component) => {
        const { uid, sequence, startDate, endDate, summary, description } = new ICAL.Event(
          component,
        );
        return {
          component,
          ...{ uid, sequence, summary, description },
          start: startDate.toString(),
          end: endDate.toString(),
          isAllDay: startDate.isDate && endDate.isDate,
        };
      }),
    };
  };
  const names = (component: ICAL.Component) => component.getAllProperties().map(({ name }) => name);

  it('has all-day events with their identity, version and reminder', () => {
    const other = { ...event, uid: eventUid('TEKLİF 7;ş', 'payment', 'a'), date: '2028-02-29' };
    const { calendar, events } = read(createCalendar([event, other], NOW));
    expect(calendar.getFirstPropertyValue('version')).toBe('2.0');
    expect(calendar.getFirstPropertyValue('method')).toBe('PUBLISH');
    expect(events.map(({ start, end }) => [start, end])).toEqual([
      ['2026-02-28', '2026-03-01'],
      ['2028-02-29', '2028-03-01'],
    ]);
    expect(events.every(({ isAllDay }) => isAllDay)).toBe(true);
    expect(events.map(({ uid }) => uid)).toEqual([event.uid, other.uid]);
    const seconds =
      (Date.parse('2026-03-10T09:30:15Z') - Date.parse('2026-01-01T00:00:00Z')) / 1000;
    expect(events.map(({ sequence }) => sequence)).toEqual([seconds, seconds]);
    for (const { component, summary } of events) {
      expect(String(component.getFirstPropertyValue('dtstamp'))).toBe('2026-03-10T09:30:15Z');
      const [alarm, ...more] = component.getAllSubcomponents('valarm');
      expect(more).toEqual([]);
      expect(alarm?.getFirstPropertyValue('action')).toBe('DISPLAY');
      expect(alarm?.getFirstPropertyValue('description')).toBe(summary);
      // Nine in the morning, because an all-day event starts at midnight.
      const trigger = alarm?.getFirstPropertyValue('trigger');
      expect(trigger).toBeInstanceOf(ICAL.Duration);
      expect((trigger as ICAL.Duration).toSeconds()).toBe(9 * 60 * 60);
    }
  });

  it('lasts one day even on the last date there is', () => {
    const [last] = read(createCalendar([{ ...event, date: '9999-12-31' }], NOW)).events;
    expect(last?.start).toBe('9999-12-31');
    expect(last?.isAllDay).toBe(true);
  });

  it('gives back Turkish, emoji and long text of several lines', () => {
    const summary = `Ödeme günü: “Kitabevi için internet mağazası” ${'şğüıöçİĞ '.repeat(20)}👩🏽‍💻🇹🇷`;
    const description = [
      'Merhaba; 1.250,00 ₺, %20 KDV dahil.',
      '',
      '  İçeride boşluk\tve \\ ters bölü\n',
      '🙂'.repeat(60),
      'x'.repeat(500),
    ].join('\n');
    const [parsed] = read(createCalendar([{ ...event, summary, description }], NOW)).events;
    expect(parsed?.summary).toBe(summary);
    expect(parsed?.description).toBe(description);
  });

  it('gets nothing extra from hostile text, whatever it is', () => {
    const hostile = fc
      .array(
        fc.oneof(
          fc.constantFrom(
            ...[
              '\r\n',
              '\n',
              '\r',
              '\u2028',
              '\u0085',
              '\u0000',
              '\r\n ',
              '\\',
              '\\n',
              ';',
              ',',
              '"',
            ],
            ...['END:VEVENT', 'BEGIN:VEVENT', 'END:VCALENDAR', 'BEGIN:VALARM', 'ACTION:AUDIO'],
            ...['ATTACH:https://evil.example', 'URL:x', 'ORGANIZER;CN=x:mailto:y', 'UID:z'],
          ),
          fc.string({ unit: 'grapheme', maxLength: 90 }),
        ),
        { maxLength: 12 },
      )
      .map((parts) => parts.join(''));
    return fc.assert(
      fc.property(hostile, hostile, (summary, description) => {
        const uid = eventUid(summary, 'follow-up');
        const { calendar, events } = read(
          createCalendar([{ ...event, uid, summary, description }, event], NOW),
        );
        expect(names(calendar)).toEqual(['version', 'prodid', 'calscale', 'method']);
        expect(calendar.getAllSubcomponents().map(({ name }) => name)).toEqual([
          'vevent',
          'vevent',
        ]);
        const [first] = events;
        for (const { component } of events) {
          expect(names(component)).toEqual([
            ...['uid', 'dtstamp', 'sequence', 'dtstart', 'dtend'],
            ...['summary', 'description', 'transp'],
          ]);
          expect(component.getAllSubcomponents().map(({ name }) => name)).toEqual(['valarm']);
        }
        // Line breaks of every kind become one, and characters without a meaning are dropped.
        const kept = (text: string) =>
          text
            .replace(/\r\n|[\r\u0085\u2028\u2029]/g, '\n')
            // eslint-disable-next-line no-control-regex
            .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
        expect(first?.uid).toBe(uid);
        expect(first?.summary).toBe(kept(summary));
        expect(first?.description).toBe(kept(description));
      }),
      { numRuns: 300 },
    );
  });
});

describe('payment dates', () => {
  const stage = (id: string, shareBps: number, due: Quote['paymentStages'][number]['due']) => ({
    ...{ id, label: id, shareBps, due },
  });
  const quote = buildQuote({
    status: 'approved',
    decidedAt: new Date('2026-03-05T12:00:00').toISOString(),
    sections: [buildSection([buildItem({ unitPrice: 100_01, unitCost: 77_31 })])],
    paymentStages: [
      stage('first', 3_333, { kind: 'acceptance' }),
      stage('second', 3_333, { kind: 'milestone', milestoneId: 'm' }),
      stage('', 3_334, { kind: 'date', date: '2026-06-01' }),
    ],
    schedule: {
      startDate: '2026-04-01',
      skipWeekends: false,
      milestones: [buildMilestone({ id: 'm', durationDays: 10 })],
    },
  });

  it('come from the approval, the schedule or the plan itself, and add up', () => {
    const { dated, undated } = paymentDates(quote);
    expect(dated.map(({ position, date }) => [position, date])).toEqual([
      [1, '2026-03-05'],
      [2, '2026-04-10'],
      [3, '2026-06-01'],
    ]);
    expect(sum(dated.map(({ amount }) => amount))).toBe(computePricing(quote).payable);
    expect(undated).toEqual([]);
    expect(JSON.stringify(dated)).not.toContain('7731');
  });

  it('are named as missing instead of being guessed', () => {
    const { dated, undated } = paymentDates({
      ...quote,
      status: 'sent',
      decidedAt: null,
      schedule: { ...quote.schedule, startDate: null },
    });
    expect(dated.map(({ stageId }) => stageId)).toEqual(['']);
    expect(undated.map(({ stageId, reason }) => [stageId, reason])).toEqual([
      ['first', 'acceptance'],
      ['second', 'start'],
    ]);
    // Version 1 did not record when a quote was approved.
    expect(paymentDates({ ...quote, decidedAt: null }).undated).toHaveLength(1);
  });
});
