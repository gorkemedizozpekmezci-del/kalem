import { addCalendarDays, weekday } from './dates';
import type { Schedule } from './quote';

export interface ScheduledMilestone {
  milestoneId: string;
  /** 1-based and inclusive, counted in working days when weekends are skipped. */
  startDay: number;
  endDay: number;
  /** ISO dates, inclusive. `null` while the project start date is unknown. */
  startDate: string | null;
  endDate: string | null;
}

export interface Timeline {
  milestones: ScheduledMilestone[];
  totalDays: number;
  /** Dates of the first and last day; `null` without a project start date or milestones. */
  startDate: string | null;
  endDate: string | null;
}

/** The date `days` working days after `isoDate`. A weekend start first moves to Monday. */
function addWorkingDays(isoDate: string, days: number): string {
  const day = weekday(isoDate);
  const start =
    day === 6 ? addCalendarDays(isoDate, 2) : day === 0 ? addCalendarDays(isoDate, 1) : isoDate;
  const daysSinceMonday = weekday(start) - 1 + days;
  const weekendDays = Math.floor(daysSinceMonday / 5) * 2;
  return addCalendarDays(start, days + weekendDays);
}

export function computeTimeline(schedule: Schedule): Timeline {
  const { startDate, skipWeekends } = schedule;
  const addDays = skipWeekends ? addWorkingDays : addCalendarDays;
  const dateOf = (day: number) => (startDate === null ? null : addDays(startDate, day - 1));

  const milestones = schedule.milestones.map((milestone) => {
    const startDay = milestone.startOffsetDays + 1;
    const endDay = milestone.startOffsetDays + milestone.durationDays;
    return {
      milestoneId: milestone.id,
      startDay,
      endDay,
      startDate: dateOf(startDay),
      endDate: dateOf(endDay),
    };
  });
  const totalDays = Math.max(0, ...milestones.map(({ endDay }) => endDay));
  return {
    milestones,
    totalDays,
    startDate: totalDays === 0 ? null : dateOf(1),
    endDate: totalDays === 0 ? null : dateOf(totalDays),
  };
}
