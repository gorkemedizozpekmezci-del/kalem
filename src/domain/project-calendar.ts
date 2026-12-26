/**
 * When projects take place, and in which weeks a pending one would meet those already approved.
 * This compares dates only: how much work there is on a day is not known.
 */
import { addCalendarDays, daysBetween, weekday } from './dates';
import { groupFamilies } from './lifecycle';
import type { Quote } from './quote';
import { computeTimeline } from './schedule';
import { countedRevision, outcomeOf } from './statistics';

/** A Monday, from which weeks are counted. */
const FIRST_MONDAY = '1970-01-05';
const WEEKEND = 0b1100000;

/** Days since that Monday; `null` without a date, or after the year 9999, which has a sign. */
const dayNumber = (isoDate: string | null) =>
  isoDate === null || isoDate.startsWith('+') ? null : daysBetween(FIRST_MONDAY, isoDate);

export const weekOf = (isoDate: string) => Math.floor(daysBetween(FIRST_MONDAY, isoDate) / 7);
/** The Monday of a week. */
export const weekStart = (week: number) => addCalendarDays(FIRST_MONDAY, week * 7);
export const weekEnd = (week: number) => addCalendarDays(FIRST_MONDAY, week * 7 + 6);

export interface Project {
  quote: Quote;
  kind: 'approved' | 'pending';
  startDate: string;
  endDate: string;
  /** For every week with a milestone, its days as bits; Monday is the lowest. */
  weeks: ReadonlyMap<number, number>;
}

export interface ProjectCalendar {
  /** Sorted by start. Those that are over according to their plan are left out. */
  projects: Project[];
  /** Without a start date or without milestones, so there is nothing to place. */
  undated: Quote[];
}

function toProject(quote: Quote, kind: Project['kind']): Project | null {
  const { milestones, startDate, endDate } = computeTimeline(quote.schedule);
  const weeks = new Map<number, number>();
  for (const milestone of milestones) {
    const first = dayNumber(milestone.startDate);
    const last = dayNumber(milestone.endDate);
    if (first === null || last === null) return null;
    for (let day = first; day <= last; day++) {
      const week = Math.floor(day / 7);
      const bit = 1 << (day - week * 7);
      if (quote.schedule.skipWeekends && bit & WEEKEND) continue;
      weeks.set(week, (weeks.get(week) ?? 0) | bit);
    }
  }
  if (startDate === null || endDate === null) return null;
  return { quote, kind, startDate, endDate, weeks };
}

/** Counts each quote by the same revision as the rest of the overview. */
export function projectCalendar(quotes: readonly Quote[], today: string): ProjectCalendar {
  const projects: Project[] = [];
  const undated: Quote[] = [];
  for (const family of groupFamilies(quotes)) {
    const quote = countedRevision(family);
    const kind = outcomeOf(quote, today);
    if (kind !== 'approved' && kind !== 'pending') continue;
    const project = toProject(quote, kind);
    if (!project) undated.push(quote);
    else if (project.endDate >= today) projects.push(project);
  }
  projects.sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) || a.quote.number.localeCompare(b.quote.number),
  );
  undated.sort((a, b) => a.number.localeCompare(b.number));
  return { projects, undated };
}

export interface Overlap {
  project: Project;
  /** Ascending, from the current week on. */
  weeks: number[];
}

/** The approved projects that have days in common with this one, and the weeks of those days. */
export function overlapsOf(project: Project, others: readonly Project[], today: string): Overlap[] {
  const now = weekOf(today);
  // Of the current week, only what is left of it.
  const ahead = (week: number) =>
    week > now ? 0b1111111 : 0b1111111 << ((weekday(today) + 6) % 7);
  return others
    .filter((other) => other !== project && other.kind === 'approved')
    .map((other) => ({
      project: other,
      weeks: [...project.weeks]
        .filter(
          ([week, days]) =>
            week >= now && (days & (other.weeks.get(week) ?? 0) & ahead(week)) !== 0,
        )
        .map(([week]) => week)
        .sort((a, b) => a - b),
    }))
    .filter(({ weeks }) => weeks.length > 0);
}

export interface WeekRun {
  first: number;
  last: number;
}

/** Joins weeks that follow each other. Expects them in ascending order. */
export function weekRuns(weeks: readonly number[]): WeekRun[] {
  const runs: WeekRun[] = [];
  for (const week of weeks) {
    const run = runs.at(-1);
    if (run && week === run.last + 1) run.last = week;
    else runs.push({ first: week, last: week });
  }
  return runs;
}

/** A year. One date far in the future must not squeeze everything else into a corner. */
const MAX_WEEKS = 52;

export interface ChartRange extends WeekRun {
  /** Something continues after the end of the chart. */
  isCut: boolean;
}

/** The weeks to draw: from the first project that is still ahead or under way. */
export function chartRange(projects: readonly Project[], today: string): ChartRange | null {
  if (projects.length === 0) return null;
  const now = weekOf(today);
  const first = Math.min(...projects.map(({ startDate }) => Math.max(now, weekOf(startDate))));
  const end = Math.max(...projects.map(({ endDate }) => weekOf(endDate)));
  const last = Math.min(end, first + MAX_WEEKS - 1);
  return { first, last, isCut: end > last };
}
