const DAY_MS = 86_400_000;

/** ISO dates are handled in UTC so that daylight saving changes cannot shift a day. */
function toUtcMs(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`);
}

export function addCalendarDays(isoDate: string, days: number): string {
  return new Date(toUtcMs(isoDate) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/** 0 is Sunday, 6 is Saturday. */
export function weekday(isoDate: string): number {
  return new Date(toUtcMs(isoDate)).getUTCDay();
}

/** The calendar date on the user's own clock, which is what "today" means on a quote. */
export function toLocalIsoDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
