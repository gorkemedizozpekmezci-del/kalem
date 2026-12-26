import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addCalendarDays, weekday } from './dates';
import {
  chartRange,
  overlapsOf,
  projectCalendar,
  weekEnd,
  weekOf,
  weekRuns,
  weekStart,
} from './project-calendar';
import type { Quote } from './quote';
import { buildMilestone, buildQuote } from './testing/builders';

/** A Wednesday. */
const TODAY = '2026-03-11';
interface Plan {
  start: string | null;
  days?: number;
  offset?: number;
  skipWeekends?: boolean;
}
const planned = (number: string, plan: Plan, overrides: Partial<Quote> = {}) =>
  buildQuote({
    number,
    status: 'approved',
    validUntil: '2026-12-31',
    schedule: {
      startDate: plan.start,
      skipWeekends: plan.skipWeekends ?? false,
      milestones: [
        buildMilestone({ startOffsetDays: plan.offset ?? 0, durationDays: plan.days ?? 5 }),
      ],
    },
    ...overrides,
  });
const numbers = (quotes: readonly Quote[]) => quotes.map(({ number }) => number);
const calendarOf = (...quotes: Quote[]) => projectCalendar(quotes, TODAY);
const shownNumbers = (...quotes: Quote[]) =>
  numbers(calendarOf(...quotes).projects.map(({ quote }) => quote));

/** The weeks in which the first of two quotes meets the second, as Mondays. */
function conflicts(a: Quote, b: Quote): string[] {
  const { projects } = calendarOf(a, b);
  const project = projects.find(({ quote }) => quote === a);
  return project
    ? overlapsOf(project, projects, TODAY).flatMap(({ weeks }) => weeks.map(weekStart))
    : [];
}

/** The days of the only milestone, counted one by one and independently of the code under test. */
function workDays({ schedule }: Quote): string[] {
  const { startOffsetDays = 0, durationDays = 0 } = schedule.milestones[0] ?? {};
  const days: string[] = [];
  for (let day = schedule.startDate ?? ''; days.length < startOffsetDays + durationDays;) {
    if (!schedule.skipWeekends || (weekday(day) !== 0 && weekday(day) !== 6)) days.push(day);
    day = addCalendarDays(day, 1);
  }
  return days.slice(startOffsetDays);
}

describe('weeks', () => {
  it('begin on Monday', () => {
    expect(weekStart(weekOf(TODAY))).toBe('2026-03-09');
    expect(weekEnd(weekOf(TODAY))).toBe('2026-03-15');
    expect(weekOf('2026-03-15')).toBe(weekOf('2026-03-09'));
    expect(weekOf('2026-03-16')).toBe(weekOf('2026-03-09') + 1);
    expect(weekStart(weekOf('1969-12-31'))).toBe('1969-12-29');
  });

  it('are joined when they follow each other', () => {
    expect(weekRuns([3, 4, 5, 8, 10, 11])).toEqual([
      { first: 3, last: 5 },
      { first: 8, last: 8 },
      { first: 10, last: 11 },
    ]);
    expect(weekRuns([])).toEqual([]);
  });
});

describe('the project calendar', () => {
  it('has approved and pending projects that are not over, by start', () => {
    const start = '2026-04-01';
    expect(
      shownNumbers(
        planned('later', { start: '2026-05-01' }),
        planned('sent', { start }, { status: 'sent' }),
        planned('draft', { start }, { status: 'draft' }),
        planned('rejected', { start }, { status: 'rejected' }),
        planned('expired', { start }, { status: 'sent', validUntil: '2026-03-10' }),
        planned('over', { start: '2026-03-01', days: 10 }),
        planned('last day', { start: '2026-03-01', days: 11 }),
      ),
    ).toEqual(['last day', 'sent', 'later']);
  });

  it('counts a quote by its latest revision that is not a draft', () => {
    const { projects } = calendarOf(
      planned('A', { start: '2026-04-01' }),
      planned('A', { start: '2026-08-01' }, { revision: 2, status: 'draft' }),
    );
    expect(projects.map(({ startDate, kind }) => [startDate, kind])).toEqual([
      ['2026-04-01', 'approved'],
    ]);
  });

  it('names what has no dates instead of guessing them', () => {
    const { projects, undated } = calendarOf(
      planned('no start', { start: null }),
      planned('beyond', { start: '9999-12-30' }),
      buildQuote({
        ...{ number: 'empty', status: 'approved' },
        schedule: { startDate: '2026-04-01', skipWeekends: true, milestones: [] },
      }),
    );
    expect(projects).toEqual([]);
    expect(numbers(undated)).toEqual(['beyond', 'empty', 'no start']);
  });
});

describe('overlaps', () => {
  const pending = { status: 'sent' } as const;

  it('are weeks with a day in common, and only with approved projects', () => {
    const a = planned('A', { start: '2026-04-01', days: 14 }, pending);
    expect(conflicts(a, planned('B', { start: '2026-04-14', days: 30 }))).toEqual(['2026-04-13']);
    expect(conflicts(a, planned('B', { start: '2026-03-20', days: 60 }))).toEqual([
      ...['2026-03-30', '2026-04-06', '2026-04-13'],
    ]);
    expect(conflicts(a, planned('B', { start: '2026-04-01' }, pending))).toEqual([]);
    // The same week, but one ends before the other begins.
    expect(conflicts(a, planned('B', { start: '2026-04-15' }))).toEqual([]);
  });

  it('leave out weekends that are not worked on, and pauses between milestones', () => {
    // Friday to Monday, against a project on that Saturday and Sunday.
    const plan = { start: '2026-04-03', days: 2 };
    const weekend = planned('B', { start: '2026-04-04', days: 2 });
    expect(conflicts(planned('A', { ...plan, skipWeekends: true }, pending), weekend)).toEqual([]);
    expect(conflicts(planned('A', plan, pending), weekend)).toEqual(['2026-03-30']);

    const paused = planned('A', { start: null }, pending);
    paused.schedule = {
      ...{ startDate: '2026-04-06', skipWeekends: false },
      milestones: [
        buildMilestone({ durationDays: 5 }),
        buildMilestone({ startOffsetDays: 21, durationDays: 5 }),
      ],
    };
    expect(conflicts(paused, planned('B', { start: '2026-04-13', days: 7 }))).toEqual([]);
  });

  it('are only about the days that are still ahead', () => {
    const a = planned('A', { start: '2026-03-01', days: 60 }, pending);
    expect(conflicts(a, planned('B', { start: '2026-02-20', days: 20 }))).toEqual(['2026-03-09']);
    // Only Monday and Tuesday of this week are common, and those are over.
    const early = planned('A', { start: '2026-03-09', days: 2 }, pending);
    early.schedule.milestones.push(buildMilestone({ startOffsetDays: 30, durationDays: 1 }));
    expect(conflicts(early, planned('B', { start: '2026-03-01', days: 15 }))).toEqual([]);
  });

  it('are found like going through the calendar day by day', () => {
    const plan = fc.record({
      offset: fc.integer({ min: 0, max: 40 }),
      days: fc.integer({ min: 1, max: 40 }),
      start: fc.integer({ min: -30, max: 60 }).map((days) => addCalendarDays(TODAY, days)),
      skipWeekends: fc.boolean(),
    });
    return fc.assert(
      fc.property(plan, plan, (first, second) => {
        const a = planned('A', first, pending);
        const b = planned('B', second);
        const { projects } = calendarOf(a, b);
        fc.pre(projects.length === 2);
        const daysB = new Set(workDays(b));
        const expected = new Set(
          workDays(a)
            .filter((day) => day >= TODAY && daysB.has(day))
            .map((day) => weekStart(weekOf(day))),
        );
        expect(conflicts(a, b)).toEqual([...expected]);
      }),
      { numRuns: 200 },
    );
  });
});

describe('the chart', () => {
  const range = (...quotes: Quote[]) => {
    const result = chartRange(calendarOf(...quotes).projects, TODAY);
    return result && [weekStart(result.first), weekEnd(result.last), result.isCut];
  };

  it('begins with the first project, but not in the past', () => {
    expect(range()).toBeNull();
    expect(range(planned('A', { start: '2026-05-05', days: 7 }))).toEqual([
      ...['2026-05-04', '2026-05-17', false],
    ]);
    expect(range(planned('A', { start: '2025-05-05', days: 365 }))).toEqual([
      ...['2026-03-09', '2026-05-10', false],
    ]);
  });

  it('ends after a year', () => {
    const far = planned('B', { start: '2030-01-01' });
    expect(range(planned('A', { start: '2026-05-04' }), far)).toEqual([
      ...['2026-05-04', '2027-05-02', true],
    ]);
  });
});
