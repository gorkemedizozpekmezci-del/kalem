import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeTimeline } from './schedule';
import { buildMilestone } from './testing/builders';

const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

describe('computeTimeline', () => {
  it('stays relative while the start date is unknown', () => {
    const timeline = computeTimeline({
      startDate: null,
      skipWeekends: false,
      milestones: [
        buildMilestone({ id: 'a', durationDays: 5 }),
        buildMilestone({ id: 'b', startOffsetDays: 3, durationDays: 10 }),
      ],
    });
    expect(timeline).toEqual({
      totalDays: 13,
      startDate: null,
      endDate: null,
      milestones: [
        { milestoneId: 'a', startDay: 1, endDay: 5, startDate: null, endDate: null },
        { milestoneId: 'b', startDay: 4, endDay: 13, startDate: null, endDate: null },
      ],
    });
  });

  it.each([
    // [start, skipWeekends, offset, duration, expected start, expected end]
    ['2026-02-27', false, 0, 3, '2026-02-27', '2026-03-01'],
    ['2028-02-28', false, 0, 2, '2028-02-28', '2028-02-29'], // leap year
    ['2026-03-27', false, 0, 5, '2026-03-27', '2026-03-31'], // across the EU clock change
    ['2026-01-05', true, 0, 5, '2026-01-05', '2026-01-09'], // Monday-Friday
    ['2026-01-05', true, 5, 1, '2026-01-12', '2026-01-12'], // next Monday
    ['2026-01-08', true, 0, 10, '2026-01-08', '2026-01-21'], // spans two weekends
    ['2026-01-10', true, 0, 1, '2026-01-12', '2026-01-12'], // Saturday start
    ['2026-01-11', true, 0, 1, '2026-01-12', '2026-01-12'], // Sunday start
  ])(
    'places %s (skip weekends: %s, offset %i, %i days)',
    (startDate, skipWeekends, startOffsetDays, durationDays, start, end) => {
      const timeline = computeTimeline({
        startDate,
        skipWeekends,
        milestones: [buildMilestone({ startOffsetDays, durationDays })],
      });
      expect(timeline.milestones[0]).toMatchObject({ startDate: start, endDate: end });
    },
  );

  it('agrees with counting working days one by one', async () => {
    const start = fc
      .integer({ min: 0, max: 3_650 })
      .map((days) => new Date(Date.UTC(2026, 0, 1 + days)).toISOString().slice(0, 10));
    await fc.assert(
      fc.property(start, fc.integer({ min: 1, max: 60 }), (startDate, durationDays) => {
        const cursor = new Date(`${startDate}T00:00:00Z`);
        let expected = '';
        for (let remaining = durationDays; remaining > 0;) {
          const date = cursor.toISOString().slice(0, 10);
          if (!isWeekend(date)) {
            expected = date;
            remaining -= 1;
          }
          cursor.setUTCDate(cursor.getUTCDate() + 1);
        }
        const timeline = computeTimeline({
          startDate,
          skipWeekends: true,
          milestones: [buildMilestone({ durationDays })],
        });
        expect(timeline.milestones[0]?.endDate).toBe(expected);
      }),
    );
  });

  it('handles an empty schedule', () => {
    const timeline = computeTimeline({ startDate: null, skipWeekends: true, milestones: [] });
    expect(timeline).toEqual({
      milestones: [],
      totalDays: 0,
      startDate: null,
      endDate: null,
    });
  });

  it('reports the first and last day of the whole schedule', () => {
    const timeline = computeTimeline({
      startDate: '2026-01-10', // Saturday
      skipWeekends: true,
      milestones: [
        buildMilestone({ startOffsetDays: 5, durationDays: 5 }),
        buildMilestone({ startOffsetDays: 2, durationDays: 1 }),
      ],
    });
    expect(timeline).toMatchObject({ startDate: '2026-01-12', endDate: '2026-01-23' });
  });
});
