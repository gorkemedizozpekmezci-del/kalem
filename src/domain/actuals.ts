/** INTERNAL. Noting what the work really took. The numbers are made from it in `scorecard.ts`. */
import { emptyJob, type Actual, type Job, type UnplannedWork } from './job';

/** Only changes what is in the patch. An entry with nothing in it is dropped. */
export function setActual(
  number: string,
  job: Job | null | undefined,
  itemId: string,
  patch: Partial<Omit<Actual, 'itemId'>>,
  now: string,
): Job {
  const known = job ?? emptyJob(number, now);
  const before = known.actuals.find((actual) => actual.itemId === itemId);
  const after: Actual = { time: null, extraCost: null, ...before, ...patch, itemId };
  const others = known.actuals.filter((actual) => actual !== before);
  const isEmpty = after.time === null && after.extraCost === null;
  return { ...known, actuals: isEmpty ? others : [...others, after], updatedAt: now };
}

/** Replaces the entry with this id where it is, or adds it at the end. */
export function putUnplanned(
  number: string,
  job: Job | null | undefined,
  entry: UnplannedWork,
  now: string,
): Job {
  const known = job ?? emptyJob(number, now);
  const isKnown = known.unplanned.some(({ id }) => id === entry.id);
  return {
    ...known,
    unplanned: isKnown
      ? known.unplanned.map((other) => (other.id === entry.id ? entry : other))
      : [...known.unplanned, entry],
    updatedAt: now,
  };
}

export const removeUnplanned = (job: Job, id: string, now: string): Job => ({
  ...job,
  unplanned: job.unplanned.filter((entry) => entry.id !== id),
  updatedAt: now,
});

export const setCompleted = (
  number: string,
  job: Job | null | undefined,
  completedOn: string | null,
  now: string,
): Job => ({ ...(job ?? emptyJob(number, now)), completedOn, updatedAt: now });
